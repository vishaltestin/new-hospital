"use server"

import { revalidatePath } from "next/cache"

import { prisma } from "@/lib/prisma"
import { getPortalPatient } from "@/lib/queries/portal"
import { getSiteInfo, publicContext } from "@/lib/public/site"
import { protectedAction } from "@/lib/rbac/guard"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { bookAppointmentInTx, withBookingTransaction } from "@/lib/scheduling/booking"
import { rateLimit } from "@/lib/security/rate-limit"
import { addDaysISO, dateOnlyUtc, formatDateISO, todayISO } from "@/lib/time/zone"
import {
  PORTAL_CANCEL_CUTOFF_MINUTES,
  portalBookingSchema,
  portalCancelSchema,
  type PortalBookingInput,
} from "@/lib/validation/public-booking"

const BOOKING_HORIZON_DAYS = 30
const MAX_UPCOMING = 5

/**
 * A signed-in patient books for themself. The patient is resolved from the
 * session — never from the request — and the booking runs through the same
 * SERIALIZABLE slot guard as staff and website bookings.
 */
export const bookPortalAppointment = protectedAction<
  PortalBookingInput,
  { appointmentId: string; appointmentNo: string; when: string; doctor: string }
>("portal:access", async (context, input) => {
  const parsed = portalBookingSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const throttle = await rateLimit(`portal-book:${context.userId}`, 10, 24 * 60 * 60_000)
  if (!throttle.allowed) {
    return actionError("You have made several bookings today. Please call the front desk for more.", {
      code: "RATE_LIMITED",
    })
  }

  const [patient, site] = await Promise.all([getPortalPatient(context), getSiteInfo()])
  if (!patient) return actionError("Your login is not linked to a patient record yet.", { code: "NOT_FOUND" })
  if (!site) return actionError("Online booking is not available right now.", { code: "UNAVAILABLE" })

  const today = todayISO(site.timezone)
  if (data.dateISO < today || data.dateISO > addDaysISO(today, BOOKING_HORIZON_DAYS)) {
    return actionError("Choose a date within the next 30 days.", {
      fieldErrors: { dateISO: ["Choose a date within the next 30 days"] },
    })
  }

  const doctor = await prisma.doctorProfile.findFirst({
    where: { id: data.doctorProfileId, facilityId: site.facilityId, isActive: true },
    select: { id: true, user: { select: { name: true } } },
  })
  if (!doctor) return actionError("That doctor is not taking online bookings.", { code: "NOT_FOUND" })

  try {
    const result = await withBookingTransaction(async (tx) => {
      const upcoming = await tx.appointment.count({
        where: { patientId: patient.id, status: "BOOKED", scheduledStart: { gte: new Date() } },
      })
      if (upcoming >= MAX_UPCOMING) throw new PortalRule(`You already have ${upcoming} upcoming appointments. Cancel one, or call the front desk.`)

      const sameDay = await tx.appointment.findFirst({
        where: {
          patientId: patient.id,
          doctorProfileId: doctor.id,
          scheduledDate: dateOnlyUtc(data.dateISO),
          status: { notIn: ["CANCELLED", "NO_SHOW"] },
        },
        select: { appointmentNo: true },
      })
      if (sameDay) throw new PortalRule(`You already have an appointment with this doctor that day (${sameDay.appointmentNo}).`)

      const seenBefore = await tx.appointment.findFirst({
        where: { patientId: patient.id, doctorProfileId: doctor.id, status: "COMPLETED" },
        select: { id: true },
      })

      const booked = await bookAppointmentInTx(tx, { ...publicContext(site), userId: context.userId }, {
        patientId: patient.id,
        doctorProfileId: doctor.id,
        dateISO: data.dateISO,
        startMinute: data.startMinute,
        type: seenBefore ? "FOLLOW_UP" : "NEW",
        source: "PORTAL",
        reason: data.reason || undefined,
      })
      const appointment = await tx.appointment.findUniqueOrThrow({
        where: { id: booked.id },
        select: { scheduledStart: true },
      })
      return { booked, appointment }
    })

    const time = new Intl.DateTimeFormat("en-IN", {
      timeZone: site.timezone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(result.appointment.scheduledStart)

    revalidatePath("/portal")
    revalidatePath("/portal/appointments")
    revalidatePath("/appointments")
    return actionOk(
      {
        appointmentId: result.booked.id,
        appointmentNo: result.booked.appointmentNo,
        when: `${formatDateISO(data.dateISO)}, ${time}`,
        doctor: doctor.user.name,
      },
      `Booked ${result.booked.appointmentNo}`
    )
  } catch (error) {
    if (error instanceof PortalRule) return actionError(error.message, { code: "CONFLICT" })
    throw error
  }
})

/** A patient cancels their own booking, up to two hours before it starts. */
export const cancelPortalAppointment = protectedAction<{ appointmentId: string; reason?: string }, null>(
  "portal:access",
  async (context, input) => {
    const parsed = portalCancelSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const patient = await getPortalPatient(context)
    if (!patient) return actionError("Your login is not linked to a patient record yet.", { code: "NOT_FOUND" })

    const appointment = await prisma.appointment.findFirst({
      // Scoped to *this* patient: another patient's id simply isn't found.
      where: { id: parsed.data.appointmentId, patientId: patient.id },
      select: { id: true, appointmentNo: true, status: true, scheduledStart: true },
    })
    if (!appointment) return actionError("Appointment not found.", { code: "NOT_FOUND" })
    if (appointment.status !== "BOOKED") {
      return actionError("Only a booked appointment that hasn't started can be cancelled online.", { code: "CONFLICT" })
    }
    const cutoff = appointment.scheduledStart.getTime() - PORTAL_CANCEL_CUTOFF_MINUTES * 60_000
    if (Date.now() > cutoff) {
      return actionError("It's less than 2 hours to your appointment — please call the front desk to cancel.", {
        code: "CONFLICT",
      })
    }

    // Compare-and-set on status so a cancel racing a check-in can't undo it.
    const { count } = await prisma.appointment.updateMany({
      where: { id: appointment.id, status: "BOOKED" },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: context.userId,
        cancellationReason: parsed.data.reason ? `Patient (portal): ${parsed.data.reason}` : "Cancelled by patient (portal)",
      },
    })
    if (count !== 1) return actionError("This appointment changed in the meantime — refresh and try again.", { code: "CONFLICT" })

    revalidatePath("/portal")
    revalidatePath("/portal/appointments")
    revalidatePath("/appointments")
    revalidatePath("/opd")
    return actionOk(null, `Appointment ${appointment.appointmentNo} cancelled`)
  }
)

class PortalRule extends Error {}

"use server"

import { headers } from "next/headers"

import { requestMeta, runWithActor } from "@/lib/audit/context"
import { toActionFailure } from "@/lib/errors"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError, type ActionResult } from "@/lib/result"
import { getDoctorDayAvailability } from "@/lib/scheduling/availability"
import { bookAppointmentInTx, withBookingTransaction } from "@/lib/scheduling/booking"
import { consumeSequence, SEQUENCE_KEYS } from "@/lib/sequences"
import { rateLimit } from "@/lib/security/rate-limit"
import { getSiteInfo, publicContext } from "@/lib/public/site"
import { addDaysISO, dateOnlyUtc, formatDateISO, todayISO } from "@/lib/time/zone"
import { publicBookingSchema, type PublicBookingInput } from "@/lib/validation/public-booking"

const BOOKING_HORIZON_DAYS = 30

export interface PublicSlot {
  startMinute: number
  label: string
  available: boolean
}

export interface PublicDaySlots {
  dateISO: string
  closedReason: string | null
  slots: PublicSlot[]
}

async function clientKey() {
  return requestMeta(await headers()).ipAddress ?? "unknown"
}

/** Open slots for one doctor on one day. Read-only, rate limited. */
export async function getPublicSlots(input: {
  doctorProfileId: string
  dateISO: string
}): Promise<ActionResult<PublicDaySlots>> {
  try {
    const throttle = await rateLimit(`public-slots:${await clientKey()}`, 120, 60_000)
    if (!throttle.allowed) {
      return actionError("You are going a little fast — wait a moment and try again.", {
        code: "RATE_LIMITED",
      })
    }
    const site = await getSiteInfo()
    if (!site) return actionError("Online booking is not available right now.", { code: "UNAVAILABLE" })

    const today = todayISO(site.timezone)
    if (
      typeof input?.doctorProfileId !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(input?.dateISO ?? "") ||
      input.dateISO < today ||
      input.dateISO > addDaysISO(today, BOOKING_HORIZON_DAYS)
    ) {
      return actionError("Choose a date within the next 30 days.", { code: "VALIDATION" })
    }

    const day = await getDoctorDayAvailability(publicContext(site), input.doctorProfileId, input.dateISO)
    if (!day) return actionError("That doctor is not taking online bookings.", { code: "NOT_FOUND" })

    return actionOk({
      dateISO: input.dateISO,
      closedReason: day.closedReason,
      slots: day.closedReason
        ? []
        : day.slots
            .filter((slot) => slot.state !== "past")
            .map((slot) => ({
              startMinute: slot.startMinute,
              label: slot.label,
              available: slot.state === "available" && slot.available > 0,
            })),
    })
  } catch (error) {
    return toActionFailure(error)
  }
}

export interface PublicBookingConfirmation {
  appointmentNo: string
  patientMrn: string
  patientName: string
  doctorName: string
  speciality: string | null
  dateLabel: string
  timeLabel: string
  room: string | null
  fee: string
  isNewPatient: boolean
}

/**
 * Books an OPD appointment from the public website.
 *
 * Defences, in order: honeypot, per-address and per-phone rate limits, schema
 * validation, booking horizon, then the same SERIALIZABLE slot guard staff
 * bookings use — so a slot can never be double-sold, however many visitors
 * click at once.
 */
export async function bookPublicAppointment(
  input: PublicBookingInput
): Promise<ActionResult<PublicBookingConfirmation>> {
  try {
    const requestHeaders = await headers()
    const meta = requestMeta(requestHeaders)
    const ip = meta.ipAddress ?? "unknown"

    // Bots fill every field. Pretend success-ish without touching the DB.
    if (input?.website) {
      return actionError("We could not complete this booking. Please call the hospital.", {
        code: "VALIDATION",
      })
    }

    const byAddress = await rateLimit(`public-book:ip:${ip}`, 8, 30 * 60_000)
    if (!byAddress.allowed) {
      return actionError(
        `Too many booking attempts from this network. Try again in ${Math.ceil(byAddress.retryAfterSeconds / 60)} minute(s) or call us.`,
        { code: "RATE_LIMITED" }
      )
    }

    const parsed = publicBookingSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const byPhone = await rateLimit(`public-book:phone:${data.phone}`, 4, 24 * 60 * 60_000)
    if (!byPhone.allowed) {
      return actionError(
        "This mobile number already has several bookings today. Please call the front desk to book more.",
        { code: "RATE_LIMITED" }
      )
    }

    const site = await getSiteInfo()
    if (!site) return actionError("Online booking is not available right now.", { code: "UNAVAILABLE" })

    const today = todayISO(site.timezone)
    if (data.dateISO < today || data.dateISO > addDaysISO(today, BOOKING_HORIZON_DAYS)) {
      return actionError("Choose a date within the next 30 days.", {
        code: "VALIDATION",
        fieldErrors: { dateISO: ["Choose a date within the next 30 days"] },
      })
    }

    const context = publicContext(site)
    const email = data.email ? data.email.toLowerCase() : null

    const doctor = await prisma.doctorProfile.findFirst({
      where: { id: data.doctorProfileId, facilityId: site.facilityId, isActive: true },
      select: { id: true, speciality: true, user: { select: { name: true } } },
    })
    if (!doctor) return actionError("That doctor is not taking online bookings.", { code: "NOT_FOUND" })

    const result = await runWithActor(
      {
        actorId: null,
        actorEmail: email,
        actorName: "Online booking",
        actorRoles: "public",
        organizationId: site.organizationId,
        facilityId: site.facilityId,
        ...meta,
      },
      () =>
        withBookingTransaction(async (tx) => {
          // Same person, same phone → same record. Family members who share a
          // phone get their own record; reception can merge if needed.
          let patient = await tx.patient.findFirst({
            where: {
              organizationId: site.organizationId,
              deletedAt: null,
              phone: data.phone,
              firstName: data.firstName,
              lastName: data.lastName,
            },
            select: { id: true, mrn: true, firstName: true, lastName: true },
          })
          const isNewPatient = !patient

          if (patient) {
            const sameDay = await tx.appointment.findFirst({
              where: {
                patientId: patient.id,
                doctorProfileId: doctor.id,
                scheduledDate: dateOnlyUtc(data.dateISO),
                status: { notIn: ["CANCELLED", "NO_SHOW"] },
              },
              select: { appointmentNo: true },
            })
            if (sameDay) {
              throw new DuplicateBooking(sameDay.appointmentNo)
            }
          } else {
            const emailTaken = email
              ? await tx.patient.findFirst({ where: { email }, select: { id: true } })
              : null
            const sequence = await consumeSequence(tx, SEQUENCE_KEYS.patientMrn)
            patient = await tx.patient.create({
              data: {
                organizationId: site.organizationId,
                facilityId: site.facilityId,
                mrn: sequence.formatted,
                firstName: data.firstName,
                lastName: data.lastName,
                gender: data.gender,
                phone: data.phone,
                email: emailTaken ? null : email,
                dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
                notes: "Registered through online booking — verify ID at first visit.",
              },
              select: { id: true, mrn: true, firstName: true, lastName: true },
            })
          }

          const booked = await bookAppointmentInTx(tx, context, {
            patientId: patient.id,
            doctorProfileId: doctor.id,
            dateISO: data.dateISO,
            startMinute: data.startMinute,
            type: "NEW",
            source: "ONLINE",
            reason: data.reason || undefined,
          })

          const appointment = await tx.appointment.findUniqueOrThrow({
            where: { id: booked.id },
            select: { room: true, fee: true, scheduledStart: true },
          })
          return { patient, isNewPatient, booked, appointment }
        })
    )

    const time = new Intl.DateTimeFormat("en-IN", {
      timeZone: site.timezone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(result.appointment.scheduledStart)

    return actionOk(
      {
        appointmentNo: result.booked.appointmentNo,
        patientMrn: result.patient.mrn,
        patientName: `${result.patient.firstName} ${result.patient.lastName}`,
        doctorName: doctor.user.name,
        speciality: doctor.speciality,
        dateLabel: formatDateISO(data.dateISO),
        timeLabel: time,
        room: result.appointment.room,
        fee: result.appointment.fee ? Number(result.appointment.fee).toLocaleString("en-IN") : "0",
        isNewPatient: result.isNewPatient,
      },
      "Appointment booked"
    )
  } catch (error) {
    if (error instanceof DuplicateBooking) {
      return actionError(
        `You already have an appointment with this doctor that day (${error.appointmentNo}).`,
        { code: "CONFLICT" }
      )
    }
    return toActionFailure(error)
  }
}

class DuplicateBooking extends Error {
  constructor(readonly appointmentNo: string) {
    super("duplicate booking")
  }
}

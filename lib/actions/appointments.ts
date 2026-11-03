"use server"

import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { getDoctorDayAvailability } from "@/lib/scheduling/availability"
import {
  bookAppointmentInTx,
  expandRecurrenceDates,
  withBookingTransaction,
} from "@/lib/scheduling/booking"
import {
  cancelAppointmentSchema,
  createAppointmentSchema,
  rescheduleAppointmentSchema,
  type CreateAppointmentInput,
} from "@/lib/validation/appointment"
import type { DoctorDayAvailability } from "@/lib/scheduling/availability"
import { dateOnlyUtc } from "@/lib/time/zone"

// ─── Read helpers used by the booking UI ─────────────────────────────────────

export const getAvailability = protectedAction<
  { doctorProfileId: string; dateISO: string },
  DoctorDayAvailability
>(["appointment:read", "appointment:create"], async (context, input) => {
  const availability = await getDoctorDayAvailability(
    context,
    input.doctorProfileId,
    input.dateISO
  )

  if (!availability)
    return actionError("Doctor not found.", { code: "NOT_FOUND" })
  return actionOk(availability)
})

export const searchPatientsForBooking = protectedAction<
  { q: string },
  {
    id: string
    mrn: string
    name: string
    phone: string | null
    dateOfBirth: string | null
  }[]
>("patient:read", async (context, input) => {
  const term = input.q.trim()
  if (term.length < 2) return actionOk([])

  const rows = await prisma.patient.findMany({
    where: {
      organizationId: context.organizationId ?? "",
      deletedAt: null,
      OR: [
        { mrn: { contains: term } },
        { firstName: { contains: term } },
        { lastName: { contains: term } },
        { phone: { contains: term } },
      ],
    },
    orderBy: { registeredAt: "desc" },
    take: 8,
    select: {
      id: true,
      mrn: true,
      firstName: true,
      lastName: true,
      phone: true,
      dateOfBirth: true,
    },
  })

  return actionOk(
    rows.map((row) => ({
      id: row.id,
      mrn: row.mrn,
      name: `${row.firstName} ${row.lastName}`,
      phone: row.phone,
      dateOfBirth: row.dateOfBirth
        ? row.dateOfBirth.toISOString().slice(0, 10)
        : null,
    }))
  )
})

// ─── Booking ─────────────────────────────────────────────────────────────────

export interface BookingResult {
  appointments: { id: string; appointmentNo: string; dateISO: string }[]
  seriesId: string | null
  skippedDates: string[]
}

export const createAppointment = protectedAction<
  CreateAppointmentInput,
  BookingResult
>("appointment:create", async (context, input) => {
  const parsed = createAppointmentSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const data = parsed.data
  const pattern = data.recurrence?.pattern ?? "NONE"
  const occurrences =
    pattern === "NONE" ? 1 : (data.recurrence?.occurrences ?? 1)
  const dates = expandRecurrenceDates({
    startDateISO: data.dateISO,
    pattern,
    interval: data.recurrence?.interval ?? 1,
    occurrences,
  })

  try {
    const result = await withBookingTransaction(async (tx) => {
      const series =
        pattern === "NONE"
          ? null
          : await tx.appointmentSeries.create({
              data: {
                organizationId: context.organizationId ?? "",
                patientId: data.patientId,
                doctorProfileId: data.doctorProfileId,
                pattern,
                interval: data.recurrence?.interval ?? 1,
                occurrences,
                startDate: dateOnlyUtc(data.dateISO),
                startMinute: data.startMinute,
                type: data.type,
                reason: data.reason || null,
                createdById: context.userId,
              },
              select: { id: true },
            })

      const appointments: BookingResult["appointments"] = []
      for (const dateISO of dates) {
        const booked = await bookAppointmentInTx(tx, context, {
          patientId: data.patientId,
          doctorProfileId: data.doctorProfileId,
          dateISO,
          startMinute: data.startMinute,
          type: data.type,
          source: data.source,
          reason: data.reason || undefined,
          notes: data.notes || undefined,
          fee: data.fee,
          room: data.room || undefined,
          seriesId: series?.id,
        })
        appointments.push({
          id: booked.id,
          appointmentNo: booked.appointmentNo,
          dateISO: booked.dateISO,
        })
      }

      return { appointments, seriesId: series?.id ?? null }
    })

    revalidatePath("/appointments")
    revalidatePath("/opd")
    revalidatePath("/dashboard")

    const message =
      result.appointments.length > 1
        ? `${result.appointments.length} appointments booked as a series.`
        : `Appointment ${result.appointments[0]?.appointmentNo} booked.`

    return actionOk({ ...result, skippedDates: [] }, message)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Booking failed."
    return actionError(message, { code: "CONFLICT" })
  }
})

export const rescheduleAppointment = protectedAction<
  { id: string; dateISO: string; startMinute: number; reason?: string },
  { id: string; appointmentNo: string }
>("appointment:update", async (context, input) => {
  const parsed = rescheduleAppointmentSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const existing = await prisma.appointment.findUnique({
    where: { id: parsed.data.id },
    select: {
      id: true,
      appointmentNo: true,
      patientId: true,
      doctorProfileId: true,
      type: true,
      source: true,
      reason: true,
      notes: true,
      fee: true,
      status: true,
    },
  })

  if (!existing)
    return actionError("Appointment not found.", { code: "NOT_FOUND" })
  if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
    return actionError(
      "Completed or cancelled appointments cannot be rescheduled.",
      {
        code: "CONFLICT",
      }
    )
  }

  try {
    const created = await withBookingTransaction(async (tx) => {
      // Close the old appointment, then book the new slot — both or neither.
      await tx.appointment.update({
        where: { id: existing.id },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelledById: context.userId,
          cancellationReason: parsed.data.reason || "Rescheduled",
        },
      })

      return bookAppointmentInTx(tx, context, {
        patientId: existing.patientId,
        doctorProfileId: existing.doctorProfileId,
        dateISO: parsed.data.dateISO,
        startMinute: parsed.data.startMinute,
        type: existing.type,
        source: existing.source,
        reason: existing.reason ?? undefined,
        notes: existing.notes ?? undefined,
        fee: Number(existing.fee),
      })
    })

    // Link the replacement back to the original for the audit story.
    await prisma.appointment.update({
      where: { id: created.id },
      data: { rescheduledFromId: existing.id },
    })

    revalidatePath("/appointments")
    revalidatePath(`/appointments/${existing.id}`)
    revalidatePath("/opd")

    return actionOk(
      { id: created.id, appointmentNo: created.appointmentNo },
      `Rescheduled — new appointment ${created.appointmentNo}.`
    )
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Reschedule failed."
    return actionError(message, { code: "CONFLICT" })
  }
})

export const cancelAppointment = protectedAction<
  { id: string; reason: string; cancelSeries: boolean },
  null
>("appointment:cancel", async (context, input) => {
  const parsed = cancelAppointmentSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const appointment = await prisma.appointment.findUnique({
    where: { id: parsed.data.id },
    select: { id: true, seriesId: true, status: true, appointmentNo: true },
  })

  if (!appointment)
    return actionError("Appointment not found.", { code: "NOT_FOUND" })
  if (appointment.status === "COMPLETED") {
    return actionError("Completed appointments cannot be cancelled.", {
      code: "CONFLICT",
    })
  }

  const cancelledAt = new Date()
  const data = {
    status: "CANCELLED" as const,
    cancelledAt,
    cancelledById: context.userId,
    cancellationReason: parsed.data.reason,
  }

  if (parsed.data.cancelSeries && appointment.seriesId) {
    const result = await prisma.appointment.updateMany({
      where: {
        seriesId: appointment.seriesId,
        status: { in: ["BOOKED", "CHECKED_IN"] },
      },
      data,
    })
    revalidatePath("/appointments")
    return actionOk(
      null,
      `Cancelled ${result.count} appointment(s) in this series.`
    )
  }

  await prisma.appointment.update({ where: { id: appointment.id }, data })

  revalidatePath("/appointments")
  revalidatePath(`/appointments/${appointment.id}`)
  revalidatePath("/opd")
  return actionOk(null, `Appointment ${appointment.appointmentNo} cancelled.`)
})

// ─── Front-desk transitions ──────────────────────────────────────────────────

/** Check-in: marks arrival and puts the patient in the doctor's OPD queue. */
export const checkInAppointment = protectedAction<
  { id: string; priority?: number },
  { tokenNo: number; tokenId: string }
>("appointment:update", async (context, input) => {
  const appointment = await prisma.appointment.findUnique({
    where: { id: input.id },
    select: {
      id: true,
      status: true,
      patientId: true,
      doctorProfileId: true,
      departmentId: true,
      facilityId: true,
      scheduledDate: true,
      appointmentNo: true,
    },
  })

  if (!appointment)
    return actionError("Appointment not found.", { code: "NOT_FOUND" })
  if (appointment.status === "CANCELLED") {
    return actionError("This appointment was cancelled.", { code: "CONFLICT" })
  }
  if (appointment.status !== "BOOKED") {
    return actionError("This patient is already checked in.", {
      code: "CONFLICT",
    })
  }

  const result = await withBookingTransaction(async (tx) => {
    await tx.appointment.update({
      where: { id: appointment.id },
      data: { status: "CHECKED_IN", checkedInAt: new Date() },
    })

    const lastToken = await tx.opdToken.findFirst({
      where: {
        doctorProfileId: appointment.doctorProfileId,
        tokenDate: appointment.scheduledDate,
      },
      orderBy: { tokenNo: "desc" },
      select: { tokenNo: true },
    })

    return tx.opdToken.create({
      data: {
        tokenNo: (lastToken?.tokenNo ?? 0) + 1,
        tokenDate: appointment.scheduledDate,
        facilityId: appointment.facilityId,
        patientId: appointment.patientId,
        doctorProfileId: appointment.doctorProfileId,
        departmentId: appointment.departmentId,
        appointmentId: appointment.id,
        status: "WAITING",
        priority: input.priority ?? 0,
        issuedById: context.userId,
      },
      select: { id: true, tokenNo: true },
    })
  })

  revalidatePath("/appointments")
  revalidatePath(`/appointments/${appointment.id}`)
  revalidatePath("/opd")

  return actionOk(
    { tokenNo: result.tokenNo, tokenId: result.id },
    `Checked in — OPD token ${result.tokenNo}.`
  )
})

export const markNoShow = protectedAction<{ id: string }, null>(
  "appointment:update",
  async (context, input) => {
    const appointment = await prisma.appointment.findUnique({
      where: { id: input.id },
      select: { id: true, status: true, appointmentNo: true },
    })
    if (!appointment)
      return actionError("Appointment not found.", { code: "NOT_FOUND" })
    if (appointment.status === "COMPLETED") {
      return actionError(
        "Completed appointments cannot be marked as a no-show.",
        {
          code: "CONFLICT",
        }
      )
    }

    await prisma.appointment.update({
      where: { id: appointment.id },
      data: {
        status: "NO_SHOW",
        cancelledById: context.userId,
        cancelledAt: new Date(),
      },
    })

    revalidatePath("/appointments")
    revalidatePath(`/appointments/${appointment.id}`)
    return actionOk(
      null,
      `Appointment ${appointment.appointmentNo} marked as no-show.`
    )
  }
)

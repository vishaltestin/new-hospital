import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors"
import { prisma, type Tx } from "@/lib/prisma"
import { consumeSequence } from "@/lib/sequences"
import {
  generateDaySlots,
  type Booking,
  type SlotException,
} from "@/lib/scheduling/slots"
import {
  dateOnlyUtc,
  utcToZonedParts,
  weekdayOf,
  zonedMinutesToUtc,
} from "@/lib/time/zone"
import type { SessionContext } from "@/lib/auth/session"
import type { CreateAppointmentInput } from "@/lib/validation/appointment"
import { expandRecurrenceDates } from "@/lib/scheduling/recurrence"

export { expandRecurrenceDates }

export interface BookedAppointment {
  id: string
  appointmentNo: string
  dateISO: string
  startMinute: number
}

/**
 * Validates that a requested time is genuinely bookable, using the same slot
 * engine the UI renders. Guards against: time outside the clinic window,
 * off-step times, capacity already reached, doctor on leave, and closed profiles.
 */
async function assertSlotBookable(
  tx: Tx,
  params: {
    doctorProfileId: string
    dateISO: string
    startMinute: number
    timezone: string
  }
) {
  const { doctorProfileId, dateISO, startMinute, timezone } = params

  const doctor = await tx.doctorProfile.findUnique({
    where: { id: doctorProfileId },
    include: { user: { select: { name: true, isActive: true } } },
  })

  if (!doctor || !doctor.isActive) throw new NotFoundError("Doctor")
  if (!doctor.isAcceptingAppointments) {
    throw new ConflictError(
      "This doctor is not accepting appointments right now."
    )
  }

  const weekday = weekdayOf(dateISO)
  const [schedules, exceptions, existing] = await Promise.all([
    tx.doctorSchedule.findMany({
      where: { doctorProfileId, dayOfWeek: weekday, isActive: true },
      select: {
        startMinute: true,
        endMinute: true,
        slotMinutes: true,
        maxPatients: true,
        room: true,
      },
    }),
    tx.scheduleException.findMany({
      where: { doctorProfileId, date: dateOnlyUtc(dateISO) },
      select: {
        type: true,
        isFullDay: true,
        startMinute: true,
        endMinute: true,
      },
    }),
    tx.appointment.findMany({
      where: {
        doctorProfileId,
        scheduledDate: dateOnlyUtc(dateISO),
        status: { notIn: ["CANCELLED", "NO_SHOW"] },
      },
      select: { scheduledStart: true },
    }),
  ])

  const bookingsBySlot = new Map<number, number>()
  for (const appointment of existing) {
    const { minutes } = utcToZonedParts(appointment.scheduledStart, timezone)
    bookingsBySlot.set(minutes, (bookingsBySlot.get(minutes) ?? 0) + 1)
  }

  const slotExceptions: SlotException[] = exceptions.map((exception) =>
    exception.isFullDay && exception.type === "LEAVE"
      ? { type: "LEAVE", isFullDay: true }
      : {
          type: exception.type as "LEAVE" | "BLOCK" | "EXTRA",
          isFullDay: false,
          startMinute: exception.startMinute ?? 0,
          endMinute: exception.endMinute ?? 24 * 60,
        }
  )

  const slots = generateDaySlots({
    windows: schedules.map((schedule) => ({
      startMinute: schedule.startMinute,
      endMinute: schedule.endMinute,
      slotMinutes: schedule.slotMinutes,
      maxPatients: schedule.maxPatients,
      room: schedule.room,
    })),
    exceptions: slotExceptions,
    bookings: [...bookingsBySlot.entries()].map<Booking>(
      ([startMinute, count]) => ({
        startMinute,
        count,
      })
    ),
    nowMinute: null, // past times are a UI concern; clerks back-date corrections
  })

  if (slots.length === 0) {
    throw new ConflictError(
      `${doctor.user.name} has no clinic scheduled on ${dateISO}.`
    )
  }

  const slot = slots.find((candidate) => candidate.startMinute === startMinute)

  if (!slot) {
    const nearest = slots
      .filter((candidate) => candidate.state === "available")
      .sort(
        (a, b) =>
          Math.abs(a.startMinute - startMinute) -
          Math.abs(b.startMinute - startMinute)
      )[0]

    throw new ValidationError(
      nearest
        ? `${startMinute} is not a clinic slot. The nearest opening is at ${nearest.time}.`
        : "That time is outside this doctor's clinic hours."
    )
  }

  if (slot.state === "full") {
    const nextOpen = slots.find(
      (candidate) =>
        candidate.state === "available" && candidate.startMinute > startMinute
    )
    throw new ConflictError(
      `The ${slot.time} slot is already taken.${
        nextOpen ? ` The next opening is at ${nextOpen.time}.` : ""
      }`
    )
  }

  return { doctor, slot }
}

/** Books a single appointment inside an existing transaction. */
export async function bookAppointmentInTx(
  tx: Tx,
  context: SessionContext,
  params: {
    patientId: string
    doctorProfileId: string
    dateISO: string
    startMinute: number
    type: CreateAppointmentInput["type"]
    source: CreateAppointmentInput["source"]
    reason?: string
    notes?: string
    fee?: number
    room?: string
    seriesId?: string
  }
): Promise<BookedAppointment> {
  const timezone = context.organization?.timezone ?? "Asia/Kolkata"

  const { doctor, slot } = await assertSlotBookable(tx, {
    doctorProfileId: params.doctorProfileId,
    dateISO: params.dateISO,
    startMinute: params.startMinute,
    timezone,
  })

  const patient = await tx.patient.findFirst({
    where: { id: params.patientId, deletedAt: null },
    select: { id: true, mrn: true },
  })
  if (!patient) throw new NotFoundError("Patient")

  const scheduledStart = zonedMinutesToUtc(
    params.dateISO,
    params.startMinute,
    timezone
  )
  const scheduledEnd = zonedMinutesToUtc(
    params.dateISO,
    slot.endMinute,
    timezone
  )

  const sequence = await consumeSequence(tx, "appointment")

  const appointment = await tx.appointment.create({
    data: {
      appointmentNo: sequence.formatted,
      organizationId: context.organizationId ?? doctor.facilityId,
      facilityId: doctor.facilityId,
      patientId: patient.id,
      doctorProfileId: doctor.id,
      departmentId: doctor.departmentId,
      scheduledDate: dateOnlyUtc(params.dateISO),
      scheduledStart,
      scheduledEnd,
      type: params.type,
      source: params.source,
      status: "BOOKED",
      reason: params.reason || null,
      notes: params.notes || null,
      room: params.room || slot.room,
      seriesId: params.seriesId ?? null,
      fee: params.fee ?? doctor.consultationFee,
      createdById: context.userId,
    },
    select: { id: true, appointmentNo: true },
  })

  return {
    id: appointment.id,
    appointmentNo: appointment.appointmentNo,
    dateISO: params.dateISO,
    startMinute: params.startMinute,
  }
}

/**
 * Runs a transaction with a small retry budget for serialization conflicts.
 * Booking relies on SERIALIZABLE isolation so two clerks cannot claim the same
 * last slot; MySQL reports that as a deadlock/serialization failure.
 */
export async function withBookingTransaction<T>(
  fn: (tx: Tx) => Promise<T>
): Promise<T> {
  const MAX_ATTEMPTS = 3

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: "Serializable",
        timeout: 15_000,
      })
    } catch (error) {
      const code = (error as { code?: string }).code
      const retryable = code === "P2034" || code === "P2028"
      if (!retryable || attempt === MAX_ATTEMPTS) throw error
      await new Promise((resolve) => setTimeout(resolve, 60 * attempt))
    }
  }

  throw new ConflictError("The slot could not be reserved. Please try again.")
}

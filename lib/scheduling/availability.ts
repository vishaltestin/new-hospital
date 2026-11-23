import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import {
  dateOnlyUtc,
  nowMinutes as currentMinutes,
  todayISO,
  utcToZonedParts,
  weekdayOf,
} from "@/lib/time/zone"
import {
  generateDaySlots,
  summariseDay,
  type Booking,
  type DaySlot,
  type SlotException,
  type SlotWindow,
} from "@/lib/scheduling/slots"

export interface DoctorDayAvailability {
  doctor: {
    id: string
    name: string
    speciality: string | null
    departmentName: string | null
    consultationFee: string
    followUpFee: string
    slotMinutes: number
    isAccepting: boolean
  }
  dateISO: string
  weekday: number
  slots: DaySlot[]
  summary: ReturnType<typeof summariseDay>
  /** Why the grid is empty, when it is. */
  closedReason: string | null
  exceptions: {
    id: string
    type: string
    isFullDay: boolean
    startMinute: number | null
    endMinute: number | null
    reason: string | null
  }[]
}

const TIMEZONE_FALLBACK = "Asia/Kolkata"

/**
 * Builds the bookable slot grid for one doctor on one day: weekly template +
 * exceptions − already-booked capacity.
 */
export async function getDoctorDayAvailability(
  context: SessionContext,
  doctorProfileId: string,
  dateISO: string
): Promise<DoctorDayAvailability | null> {
  const timezone = context.organization?.timezone ?? TIMEZONE_FALLBACK
  const weekday = weekdayOf(dateISO)

  const doctor = await prisma.doctorProfile.findFirst({
    where: { id: doctorProfileId },
    include: {
      user: {
        select: { id: true, name: true, isActive: true, deletedAt: true },
      },
      department: { select: { name: true } },
    },
  })

  if (!doctor || !doctor.isActive) return null

  const [schedules, exceptions, appointments] = await Promise.all([
    prisma.doctorSchedule.findMany({
      where: { doctorProfileId, dayOfWeek: weekday, isActive: true },
      select: {
        startMinute: true,
        endMinute: true,
        slotMinutes: true,
        maxPatients: true,
        room: true,
      },
    }),
    prisma.scheduleException.findMany({
      where: { doctorProfileId, date: dateOnlyUtc(dateISO) },
      select: {
        id: true,
        type: true,
        isFullDay: true,
        startMinute: true,
        endMinute: true,
        reason: true,
      },
    }),
    prisma.appointment.findMany({
      where: {
        doctorProfileId,
        scheduledDate: dateOnlyUtc(dateISO),
        status: { notIn: ["CANCELLED", "NO_SHOW"] },
      },
      select: { scheduledStart: true },
    }),
  ])

  const windows: SlotWindow[] = schedules.map((schedule) => ({
    startMinute: schedule.startMinute,
    endMinute: schedule.endMinute,
    slotMinutes: schedule.slotMinutes,
    maxPatients: schedule.maxPatients,
    room: schedule.room,
  }))

  const slotExceptions: SlotException[] = exceptions.map((exception) => {
    if (exception.isFullDay && exception.type === "LEAVE") {
      return { type: "LEAVE", isFullDay: true }
    }
    return {
      type: exception.type as "LEAVE" | "BLOCK" | "EXTRA",
      isFullDay: false,
      startMinute: exception.startMinute ?? 0,
      endMinute: exception.endMinute ?? 24 * 60,
    }
  })

  const bookedBySlot = new Map<number, number>()
  for (const appointment of appointments) {
    const { minutes } = utcToZonedParts(appointment.scheduledStart, timezone)
    bookedBySlot.set(minutes, (bookedBySlot.get(minutes) ?? 0) + 1)
  }
  const bookings: Booking[] = [...bookedBySlot.entries()].map(
    ([startMinute, count]) => ({
      startMinute,
      count,
    })
  )

  const isToday = dateISO === todayISO(timezone)
  const slots = generateDaySlots({
    windows,
    exceptions: slotExceptions,
    bookings,
    nowMinute: isToday ? currentMinutes(timezone) : null,
    defaultSlotMinutes: doctor.slotMinutes,
    defaultMaxPatients: doctor.maxPatientsPerSlot,
  })

  const hasFullDayLeave = exceptions.some(
    (exception) => exception.type === "LEAVE" && exception.isFullDay
  )

  let closedReason: string | null = null
  if (!doctor.isAcceptingAppointments)
    closedReason = "This doctor is not accepting new appointments."
  else if (hasFullDayLeave) closedReason = "The doctor is on leave that day."
  else if (slots.length === 0)
    closedReason = "No clinic is scheduled for this weekday."

  return {
    doctor: {
      id: doctor.id,
      name: doctor.user.name,
      speciality: doctor.speciality,
      departmentName: doctor.department?.name ?? null,
      consultationFee: doctor.consultationFee.toString(),
      followUpFee: doctor.followUpFee.toString(),
      slotMinutes: doctor.slotMinutes,
      isAccepting: doctor.isAcceptingAppointments,
    },
    dateISO,
    weekday,
    slots,
    summary: summariseDay(slots),
    closedReason,
    exceptions: exceptions.map((exception) => ({
      id: exception.id,
      type: exception.type,
      isFullDay: exception.isFullDay,
      startMinute: exception.startMinute,
      endMinute: exception.endMinute,
      reason: exception.reason,
    })),
  }
}

/** Next N days of availability counts, for the booking form's date strip. */
export async function getDoctorWeekOverview(
  context: SessionContext,
  doctorProfileId: string,
  startDateISO: string,
  days = 7
) {
  const { addDaysISO } = await import("@/lib/time/zone")
  const overview: {
    dateISO: string
    weekday: number
    available: number
    total: number
  }[] = []

  for (let index = 0; index < days; index += 1) {
    const dateISO = addDaysISO(startDateISO, index)
    const availability = await getDoctorDayAvailability(
      context,
      doctorProfileId,
      dateISO
    )
    overview.push({
      dateISO,
      weekday: weekdayOf(dateISO),
      available: availability?.summary.available ?? 0,
      total: availability?.summary.totalSlots ?? 0,
    })
  }

  return overview
}

/** Doctors available in the org (with their schedule summary) for pickers. */
export async function listBookableDoctors(context: SessionContext) {
  return prisma.doctorProfile.findMany({
    where: {
      isActive: true,
      user: { isActive: true, deletedAt: null },
      ...(context.facilityId ? { facilityId: context.facilityId } : {}),
    },
    orderBy: [{ department: { name: "asc" } }, { user: { name: "asc" } }],
    select: {
      id: true,
      speciality: true,
      consultationFee: true,
      isAcceptingAppointments: true,
      user: { select: { id: true, name: true, image: true } },
      department: { select: { id: true, name: true } },
      schedules: {
        where: { isActive: true },
        select: { dayOfWeek: true, startMinute: true, endMinute: true },
        orderBy: { dayOfWeek: "asc" },
      },
    },
  })
}

"use server"

import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import {
  doctorProfileSchema,
  doctorProfileUpdateSchema,
  doctorScheduleSchema,
  scheduleExceptionSchema,
  type DoctorProfileInput,
  type DoctorProfileUpdateInput,
  type DoctorScheduleInput,
  type ScheduleExceptionInput,
} from "@/lib/validation/appointment"
import { dateOnlyUtc, parseTimeToMinutes } from "@/lib/time/zone"

export const createDoctorProfile = protectedAction<
  DoctorProfileInput,
  { id: string }
>("doctor:manage", async (context, input) => {
  const parsed = doctorProfileSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const data = parsed.data

  const user = await prisma.user.findFirst({
    where: { id: data.userId, deletedAt: null },
    select: {
      id: true,
      name: true,
      facilityId: true,
      roles: { select: { role: { select: { slug: true } } } },
    },
  })
  if (!user)
    return actionError("Staff member not found.", { code: "NOT_FOUND" })

  if (!user.roles.some((entry) => entry.role.slug === "doctor")) {
    return actionError(
      "That staff member does not hold the Doctor role. Assign the role first.",
      { code: "VALIDATION" }
    )
  }

  const existing = await prisma.doctorProfile.findUnique({
    where: { userId: user.id },
    select: { id: true },
  })
  if (existing) {
    return actionError("This staff member already has a doctor profile.", {
      code: "CONFLICT",
    })
  }

  const facilityId = user.facilityId ?? context.facilityId
  if (!facilityId) {
    return actionError("Assign the staff member to a facility first.", {
      code: "VALIDATION",
    })
  }

  const profile = await prisma.doctorProfile.create({
    data: {
      userId: user.id,
      facilityId,
      departmentId: data.departmentId || null,
      registrationNo: data.registrationNo || null,
      qualifications: data.qualifications || null,
      speciality: data.speciality || null,
      consultationFee: data.consultationFee,
      followUpFee: data.followUpFee,
      slotMinutes: data.slotMinutes,
      isAcceptingAppointments: data.isAcceptingAppointments,
    },
    select: { id: true },
  })

  revalidatePath("/doctors")
  return actionOk(profile, `${user.name} can now take appointments.`)
})

export const updateDoctorProfile = protectedAction<
  DoctorProfileUpdateInput,
  null
>("doctor:manage", async (context, input) => {
  const parsed = doctorProfileUpdateSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const doctor = await prisma.doctorProfile.findFirst({
    where: {
      id: data.doctorProfileId,
      facility: { organizationId: context.organizationId ?? "" },
    },
    select: { id: true },
  })
  if (!doctor) return actionError("Doctor not found.", { code: "NOT_FOUND" })

  if (data.departmentId) {
    const department = await prisma.department.findFirst({
      where: {
        id: data.departmentId,
        facility: { organizationId: context.organizationId ?? "" },
      },
      select: { id: true },
    })
    if (!department)
      return actionError("Choose a valid department.", {
        code: "VALIDATION",
        fieldErrors: { departmentId: ["Choose a valid department"] },
      })
  }

  await prisma.doctorProfile.update({
    where: { id: doctor.id },
    data: {
      departmentId: data.departmentId || null,
      consultationFee: data.consultationFee,
      followUpFee: data.followUpFee,
      slotMinutes: data.slotMinutes,
      isAcceptingAppointments: data.isActive && data.isAcceptingAppointments,
      isActive: data.isActive,
      registrationNo: data.registrationNo || null,
      qualifications: data.qualifications || null,
      speciality: data.speciality || null,
    },
  })

  revalidatePath("/doctors")
  revalidatePath(`/doctors/${doctor.id}`)
  revalidatePath("/appointments")
  return actionOk(null, "Doctor profile updated.")
})

export const createDoctorSchedule = protectedAction<
  DoctorScheduleInput,
  { id: string }
>("doctor:manage", async (_context, input) => {
  const parsed = doctorScheduleSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const data = parsed.data
  const startMinute = parseTimeToMinutes(data.startTime)
  const endMinute = parseTimeToMinutes(data.endTime)

  const doctor = await prisma.doctorProfile.findUnique({
    where: { id: data.doctorProfileId },
    select: { id: true, facilityId: true },
  })
  if (!doctor) return actionError("Doctor not found.", { code: "NOT_FOUND" })

  // Reject overlapping clinics on the same weekday.
  const overlap = await prisma.doctorSchedule.findFirst({
    where: {
      doctorProfileId: doctor.id,
      dayOfWeek: data.dayOfWeek,
      isActive: true,
      AND: [
        { startMinute: { lt: endMinute } },
        { endMinute: { gt: startMinute } },
      ],
    },
    select: { id: true, startMinute: true, endMinute: true },
  })

  if (overlap) {
    return actionError(
      "This clinic overlaps an existing schedule for that day.",
      {
        code: "CONFLICT",
      }
    )
  }

  const schedule = await prisma.doctorSchedule.create({
    data: {
      doctorProfileId: doctor.id,
      facilityId: doctor.facilityId,
      dayOfWeek: data.dayOfWeek,
      startMinute,
      endMinute,
      slotMinutes: data.slotMinutes,
      maxPatients: data.maxPatients,
      room: data.room || null,
    },
    select: { id: true },
  })

  revalidatePath("/doctors")
  revalidatePath(`/doctors/${doctor.id}`)
  return actionOk(schedule, "Clinic session added.")
})

export const deleteDoctorSchedule = protectedAction<
  { scheduleId: string },
  null
>("doctor:manage", async (_context, input) => {
  const schedule = await prisma.doctorSchedule.findUnique({
    where: { id: input.scheduleId },
    select: { id: true, doctorProfileId: true },
  })
  if (!schedule)
    return actionError("Schedule not found.", { code: "NOT_FOUND" })

  await prisma.doctorSchedule.delete({ where: { id: schedule.id } })

  revalidatePath("/doctors")
  revalidatePath(`/doctors/${schedule.doctorProfileId}`)
  return actionOk(null, "Clinic session removed.")
})

export const addScheduleException = protectedAction<
  ScheduleExceptionInput,
  { id: string }
>("doctor:manage", async (context, input) => {
  const parsed = scheduleExceptionSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const data = parsed.data

  const exception = await prisma.scheduleException.create({
    data: {
      doctorProfileId: data.doctorProfileId,
      date: dateOnlyUtc(data.dateISO),
      type: data.type,
      isFullDay: data.isFullDay,
      startMinute: data.isFullDay
        ? null
        : parseTimeToMinutes(data.startTime ?? "00:00"),
      endMinute: data.isFullDay
        ? null
        : parseTimeToMinutes(data.endTime ?? "00:00"),
      reason: data.reason || null,
      createdById: context.userId,
    },
    select: { id: true },
  })

  // A leave day with existing bookings should surface immediately, not silently.
  const existingBookings = await prisma.appointment.count({
    where: {
      doctorProfileId: data.doctorProfileId,
      scheduledDate: dateOnlyUtc(data.dateISO),
      status: { in: ["BOOKED", "CHECKED_IN"] },
    },
  })

  revalidatePath("/doctors")
  revalidatePath(`/doctors/${data.doctorProfileId}`)
  revalidatePath("/appointments")

  return actionOk(
    exception,
    existingBookings > 0
      ? `Day blocked. ${existingBookings} existing appointment(s) on that date still need to be rebooked or cancelled.`
      : "Day blocked."
  )
})

export const removeScheduleException = protectedAction<
  { exceptionId: string },
  null
>("doctor:manage", async (_context, input) => {
  const exception = await prisma.scheduleException.findUnique({
    where: { id: input.exceptionId },
    select: { id: true, doctorProfileId: true },
  })
  if (!exception)
    return actionError("Exception not found.", { code: "NOT_FOUND" })

  await prisma.scheduleException.delete({ where: { id: exception.id } })

  revalidatePath("/doctors")
  revalidatePath(`/doctors/${exception.doctorProfileId}`)
  return actionOk(null, "Exception removed.")
})

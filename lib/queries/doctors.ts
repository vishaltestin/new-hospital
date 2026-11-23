import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { dateOnlyUtc, todayISO } from "@/lib/time/zone"

export async function listDoctors(
  context: SessionContext,
  options: { includeInactive?: boolean } = {}
) {
  const timezone = context.organization?.timezone ?? "Asia/Kolkata"
  const today = dateOnlyUtc(todayISO(timezone))

  const doctors = await prisma.doctorProfile.findMany({
    where: {
      ...(options.includeInactive ? {} : { isActive: true }),
      ...(context.facilityId ? { facilityId: context.facilityId } : {}),
    },
    orderBy: [
      { isActive: "desc" },
      { department: { name: "asc" } },
      { user: { name: "asc" } },
    ],
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          image: true,
          isActive: true,
        },
      },
      department: { select: { id: true, name: true } },
      schedules: {
        where: { isActive: true },
        orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
      },
      _count: { select: { appointments: true } },
    },
  })

  const todaysCounts = await prisma.appointment.groupBy({
    by: ["doctorProfileId"],
    where: {
      scheduledDate: today,
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
    },
    _count: { _all: true },
  })

  const todayByDoctor = new Map(
    todaysCounts.map((row) => [row.doctorProfileId, row._count._all])
  )

  return doctors.map((doctor) => ({
    ...doctor,
    todayCount: todayByDoctor.get(doctor.id) ?? 0,
  }))
}

export async function getDoctor(
  context: SessionContext,
  doctorProfileId: string
) {
  const doctor = await prisma.doctorProfile.findFirst({
    where: {
      id: doctorProfileId,
      ...(context.facilityId ? { facilityId: context.facilityId } : {}),
    },
    include: {
      user: {
        select: { id: true, name: true, email: true, phone: true, image: true },
      },
      facility: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      schedules: { orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }] },
      exceptions: {
        where: {
          date: { gte: dateOnlyUtc(todayISO(context.organization?.timezone)) },
        },
        orderBy: { date: "asc" },
        take: 10,
      },
      _count: { select: { appointments: true } },
    },
  })

  if (!doctor) return null

  const upcoming = await prisma.appointment.findMany({
    where: {
      doctorProfileId,
      scheduledStart: { gte: new Date() },
      status: { in: ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"] },
    },
    orderBy: { scheduledStart: "asc" },
    take: 8,
    select: {
      id: true,
      appointmentNo: true,
      scheduledStart: true,
      status: true,
      type: true,
      patient: {
        select: { id: true, mrn: true, firstName: true, lastName: true },
      },
    },
  })

  return { doctor, upcoming }
}

/** Staff who hold the Doctor role but have no scheduling profile yet. */
export async function listUnprofiledDoctors(context: SessionContext) {
  return prisma.user.findMany({
    where: {
      organizationId: context.organizationId ?? "",
      deletedAt: null,
      isActive: true,
      doctorProfile: null,
      roles: { some: { role: { slug: "doctor" } } },
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, designation: true },
  })
}

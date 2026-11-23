import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import type { AppointmentListQuery } from "@/lib/validation/appointment"
import type { Prisma } from "@/generated/prisma/client"
import { dateOnlyUtc, todayISO } from "@/lib/time/zone"

export async function listAppointments(
  context: SessionContext,
  query: AppointmentListQuery
) {
  const timezone = context.organization?.timezone ?? "Asia/Kolkata"
  const dateISO = query.date ?? todayISO(timezone)

  const where: Prisma.AppointmentWhereInput = {
    organizationId: context.organizationId ?? "",
    scheduledDate: dateOnlyUtc(dateISO),
  }

  if (query.doctorProfileId) where.doctorProfileId = query.doctorProfileId
  if (query.status) where.status = query.status

  if (query.q) {
    const term = query.q.trim()
    where.OR = [
      { appointmentNo: { contains: term } },
      { patient: { mrn: { contains: term } } },
      { patient: { firstName: { contains: term } } },
      { patient: { lastName: { contains: term } } },
      { patient: { phone: { contains: term } } },
    ]
  }

  const [rows, total] = await Promise.all([
    prisma.appointment.findMany({
      where,
      orderBy: [{ scheduledStart: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        appointmentNo: true,
        scheduledStart: true,
        scheduledEnd: true,
        type: true,
        status: true,
        source: true,
        reason: true,
        fee: true,
        room: true,
        patient: {
          select: {
            id: true,
            mrn: true,
            firstName: true,
            lastName: true,
            phone: true,
          },
        },
        doctorProfile: {
          select: {
            id: true,
            speciality: true,
            user: { select: { id: true, name: true } },
            department: { select: { name: true } },
          },
        },
        opdToken: { select: { tokenNo: true, status: true } },
      },
    }),
    prisma.appointment.count({ where }),
  ])

  return {
    // Decimal is not serialisable across the server/client boundary.
    rows: rows.map((row) => ({ ...row, fee: row.fee == null ? null : row.fee.toString() })),
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount: Math.max(1, Math.ceil(total / query.pageSize)),
    dateISO,
  }
}

export async function getDayStats(context: SessionContext, dateISO: string) {
  const where: Prisma.AppointmentWhereInput = {
    organizationId: context.organizationId ?? "",
    scheduledDate: dateOnlyUtc(dateISO),
  }

  const [total, byStatus, revenue] = await Promise.all([
    prisma.appointment.count({ where }),
    prisma.appointment.groupBy({
      by: ["status"],
      where,
      _count: { _all: true },
    }),
    prisma.appointment.aggregate({
      where: {
        ...where,
        status: { in: ["COMPLETED", "IN_CONSULTATION", "CHECKED_IN"] },
      },
      _sum: { fee: true },
    }),
  ])

  const counts = Object.fromEntries(
    byStatus.map((entry) => [entry.status, entry._count._all])
  ) as Record<string, number>

  return {
    total,
    booked: counts.BOOKED ?? 0,
    checkedIn: counts.CHECKED_IN ?? 0,
    inConsultation: counts.IN_CONSULTATION ?? 0,
    completed: counts.COMPLETED ?? 0,
    cancelled: counts.CANCELLED ?? 0,
    noShow: counts.NO_SHOW ?? 0,
    expectedRevenue: revenue._sum.fee?.toString() ?? "0",
  }
}

export async function getAppointment(context: SessionContext, id: string) {
  const timezone = context.organization?.timezone ?? "Asia/Kolkata"

  const appointment = await prisma.appointment.findFirst({
    where: { id, organizationId: context.organizationId ?? "" },
    include: {
      patient: {
        select: {
          id: true,
          mrn: true,
          firstName: true,
          lastName: true,
          phone: true,
          gender: true,
          dateOfBirth: true,
          bloodGroup: true,
        },
      },
      doctorProfile: {
        include: {
          user: { select: { id: true, name: true, phone: true } },
          department: { select: { id: true, name: true } },
        },
      },
      facility: { select: { id: true, name: true } },
      series: true,
      opdToken: true,
      createdBy: { select: { name: true } },
      cancelledBy: { select: { name: true } },
    },
  })

  if (!appointment) return null

  const seriesAppointments = appointment.seriesId
    ? await prisma.appointment.findMany({
        where: { seriesId: appointment.seriesId },
        orderBy: { scheduledStart: "asc" },
        select: {
          id: true,
          appointmentNo: true,
          scheduledStart: true,
          status: true,
        },
      })
    : []

  const history = await prisma.appointment.findMany({
    where: { patientId: appointment.patientId, id: { not: appointment.id } },
    orderBy: { scheduledStart: "desc" },
    take: 5,
    select: {
      id: true,
      appointmentNo: true,
      scheduledStart: true,
      status: true,
      doctorProfile: { select: { user: { select: { name: true } } } },
    },
  })

  return { appointment, seriesAppointments, history, timezone }
}

/** Appointments for a patient timeline (used on the patient 360 page). */
export async function getPatientAppointments(
  context: SessionContext,
  patientId: string
) {
  const now = new Date()

  const [upcoming, past] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        patientId,
        organizationId: context.organizationId ?? "",
        scheduledStart: { gte: now },
        status: { in: ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"] },
      },
      orderBy: { scheduledStart: "asc" },
      take: 5,
      select: {
        id: true,
        appointmentNo: true,
        scheduledStart: true,
        status: true,
        type: true,
        doctorProfile: {
          select: {
            user: { select: { name: true } },
            department: { select: { name: true } },
          },
        },
      },
    }),
    prisma.appointment.findMany({
      where: {
        patientId,
        organizationId: context.organizationId ?? "",
        OR: [
          { scheduledStart: { lt: now } },
          { status: { in: ["COMPLETED", "CANCELLED", "NO_SHOW"] } },
        ],
      },
      orderBy: { scheduledStart: "desc" },
      take: 5,
      select: {
        id: true,
        appointmentNo: true,
        scheduledStart: true,
        status: true,
        type: true,
        doctorProfile: {
          select: {
            user: { select: { name: true } },
            department: { select: { name: true } },
          },
        },
      },
    }),
  ])

  return { upcoming, past }
}

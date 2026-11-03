import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { caseDurationMinutes, isCaseLate, theatreUtilisation } from "@/lib/criticalcare/rules"

function orgScope(context: SessionContext) {
  return { organizationId: context.organizationId ?? "" }
}

const LIST_SELECT = {
  id: true,
  caseNo: true,
  procedureName: true,
  procedureCode: true,
  site: true,
  urgency: true,
  status: true,
  plannedStart: true,
  plannedEnd: true,
  actualStart: true,
  actualEnd: true,
  estimatedMinutes: true,
  anaesthesiaType: true,
  asaGrade: true,
  patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
  theatre: { select: { id: true, code: true, name: true } },
  surgeon: { select: { id: true, name: true } },
  anaesthetist: { select: { id: true, name: true } },
  admission: { select: { id: true, admissionNo: true } },
} as const

/** The day's list, in theatre order, plus anything late or unassigned. */
export async function getOtSchedule(
  context: SessionContext,
  filter: { dateISO?: string } = {}
) {
  const day = filter.dateISO ? new Date(`${filter.dateISO}T00:00:00`) : new Date()
  day.setHours(0, 0, 0, 0)
  const nextDay = new Date(day.getTime() + 86_400_000)

  const [cases, theatres] = await Promise.all([
    prisma.surgicalCase.findMany({
      where: {
        ...orgScope(context),
        plannedStart: { gte: day, lt: nextDay },
      },
      orderBy: [{ plannedStart: "asc" }],
      select: LIST_SELECT,
    }),
    listTheatres(context),
  ])

  const now = new Date()
  const rows = cases.map((row) => ({
    ...row,
    late: isCaseLate(row, now),
    duration: caseDurationMinutes(row.actualStart, row.actualEnd),
  }))

  const live = rows.filter((row) => row.status !== "CANCELLED")
  const utilisation = theatreUtilisation(
    live.map((row) => ({
      theatreId: row.theatre?.id ?? null,
      plannedStart: row.plannedStart,
      plannedEnd: row.plannedEnd,
    })),
    theatres.filter((theatre) => theatre.isActive).map((theatre) => theatre.id)
  )

  return {
    date: day,
    rows,
    theatres,
    utilisation,
    counts: {
      total: rows.length,
      scheduled: rows.filter((row) => row.status === "SCHEDULED").length,
      inProgress: rows.filter((row) => row.status === "IN_PROGRESS").length,
      completed: rows.filter((row) => row.status === "COMPLETED").length,
      cancelled: rows.filter((row) => row.status === "CANCELLED").length,
      late: rows.filter((row) => row.late).length,
      emergency: rows.filter((row) => row.urgency === "EMERGENCY").length,
      unassigned: rows.filter((row) => !row.theatre).length,
    },
  }
}

export async function listSurgicalCases(
  context: SessionContext,
  filter: { scope?: "upcoming" | "past" | "all"; q?: string } = {}
) {
  const scope = filter.scope ?? "upcoming"
  const now = new Date()
  return prisma.surgicalCase.findMany({
    where: {
      ...orgScope(context),
      ...(scope === "upcoming" ? { plannedStart: { gte: now }, status: { not: "CANCELLED" } } : {}),
      ...(scope === "past" ? { plannedStart: { lt: now } } : {}),
      ...(filter.q
        ? {
            OR: [
              { caseNo: { contains: filter.q } },
              { procedureName: { contains: filter.q } },
              { patient: { mrn: { contains: filter.q } } },
              { patient: { lastName: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    orderBy: { plannedStart: scope === "upcoming" ? "asc" : "desc" },
    take: 100,
    select: LIST_SELECT,
  })
}

export async function getSurgicalCase(context: SessionContext, id: string) {
  const surgery = await prisma.surgicalCase.findFirst({
    where: { id, ...orgScope(context) },
    include: {
      patient: {
        select: {
          id: true,
          mrn: true,
          firstName: true,
          lastName: true,
          dateOfBirth: true,
          gender: true,
          bloodGroup: true,
          phone: true,
        },
      },
      theatre: { select: { id: true, code: true, name: true, type: true, status: true } },
      admission: { select: { id: true, admissionNo: true, status: true } },
      encounter: { select: { id: true, encounterNo: true } },
      surgeon: { select: { id: true, name: true } },
      anaesthetist: { select: { id: true, name: true } },
      scrubNurse: { select: { id: true, name: true } },
      circulatingNurse: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      preOp: { include: { checkedBy: { select: { name: true } } } },
      intraOp: { include: { recordedBy: { select: { name: true } } } },
      postOp: {
        include: {
          handoverTo: { select: { name: true } },
          recordedBy: { select: { name: true } },
        },
      },
    },
  })
  if (!surgery) return null

  return {
    ...surgery,
    duration: caseDurationMinutes(surgery.actualStart, surgery.actualEnd),
    checklistReady: Boolean(surgery.preOp?.consentSigned && surgery.preOp?.pacDone),
  }
}

export async function listTheatres(context: SessionContext) {
  return prisma.operationTheatre.findMany({
    where: { facilityId: context.facilityId ?? undefined },
    orderBy: [{ isActive: "desc" }, { code: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      type: true,
      status: true,
      floor: true,
      isActive: true,
      _count: { select: { cases: true } },
    },
  })
}

/** Surgeons, anaesthetists and nurses for the team pickers. */
export async function listOtStaff(context: SessionContext) {
  const users = await prisma.user.findMany({
    where: {
      organizationId: context.organizationId ?? undefined,
      status: "ACTIVE",
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      designation: true,
      roles: { select: { role: { select: { slug: true } } } },
    },
  })

  const slugs = (user: (typeof users)[number]) => user.roles.map((entry) => entry.role.slug)
  return {
    surgeons: users.filter((user) =>
      slugs(user).some((slug) => ["doctor", "super-admin", "hospital-admin"].includes(slug))
    ),
    anaesthetists: users.filter((user) =>
      slugs(user).some((slug) => ["doctor", "super-admin", "hospital-admin"].includes(slug))
    ),
    nurses: users.filter((user) => slugs(user).includes("nurse")),
  }
}

export async function getOtStats(context: SessionContext) {
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)
  const weekAhead = new Date(startOfDay.getTime() + 7 * 86_400_000)

  const [today, week, pending, theatres] = await Promise.all([
    prisma.surgicalCase.count({
      where: { ...orgScope(context), plannedStart: { gte: startOfDay, lt: new Date(startOfDay.getTime() + 86_400_000) } },
    }),
    prisma.surgicalCase.count({
      where: {
        ...orgScope(context),
        plannedStart: { gte: startOfDay, lt: weekAhead },
        status: { not: "CANCELLED" },
      },
    }),
    prisma.surgicalCase.count({
      where: { ...orgScope(context), status: { in: ["REQUESTED", "SCHEDULED"] } },
    }),
    listTheatres(context),
  ])

  return {
    today,
    week,
    pending,
    theatres: theatres.length,
    available: theatres.filter((theatre) => theatre.status === "AVAILABLE" && theatre.isActive).length,
  }
}

/** Cases for one admission or encounter — the OT card on the chart. */
export async function getPatientSurgery(
  context: SessionContext,
  filter: { patientId?: string; admissionId?: string }
) {
  if (!filter.patientId && !filter.admissionId) return []
  return prisma.surgicalCase.findMany({
    where: {
      ...orgScope(context),
      ...(filter.admissionId ? { admissionId: filter.admissionId } : { patientId: filter.patientId }),
    },
    orderBy: { plannedStart: "desc" },
    take: 8,
    select: {
      id: true,
      caseNo: true,
      procedureName: true,
      status: true,
      urgency: true,
      plannedStart: true,
      actualStart: true,
      actualEnd: true,
      theatre: { select: { name: true } },
      surgeon: { select: { name: true } },
    },
  })
}

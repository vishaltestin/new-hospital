import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { TRIAGE_LEVELS, minutesBeyondTarget, triageRank } from "@/lib/criticalcare/rules"

function orgScope(context: SessionContext) {
  return { organizationId: context.organizationId ?? "" }
}

const LIVE_STATUSES = ["WAITING", "TRIAGED", "IN_TREATMENT", "OBSERVATION"] as const

/** The department board: everyone still in the department, sickest first. */
export async function getErBoard(context: SessionContext) {
  const visits = await prisma.emergencyVisit.findMany({
    where: { ...orgScope(context), status: { in: [...LIVE_STATUSES] } },
    orderBy: [{ arrivalAt: "asc" }],
    select: {
      id: true,
      erNo: true,
      chiefComplaint: true,
      arrivalAt: true,
      arrivalMode: true,
      status: true,
      triageLevel: true,
      triagedAt: true,
      isMlc: true,
      patient: {
        select: { id: true, mrn: true, firstName: true, lastName: true, dateOfBirth: true, gender: true },
      },
      bay: { select: { id: true, code: true, ward: { select: { name: true } } } },
      attending: { select: { name: true } },
    },
  })

  const now = new Date()
  const rows = visits
    .map((visit) => ({
      ...visit,
      beyondTarget: minutesBeyondTarget(visit.triageLevel, visit.arrivalAt, now),
      waitingMinutes: Math.max(0, Math.round((now.getTime() - visit.arrivalAt.getTime()) / 60_000)),
    }))
    .sort((a, b) => {
      const rank = triageRank(a.triageLevel) - triageRank(b.triageLevel)
      if (rank !== 0) return rank
      return a.arrivalAt.getTime() - b.arrivalAt.getTime()
    })

  return {
    rows,
    counts: {
      total: rows.length,
      untriaged: rows.filter((row) => !row.triageLevel).length,
      critical: rows.filter(
        (row) => row.triageLevel === "RESUSCITATION" || row.triageLevel === "EMERGENT"
      ).length,
      breached: rows.filter((row) => (row.beyondTarget ?? 0) > 0).length,
      mlc: rows.filter((row) => row.isMlc).length,
    },
  }
}

export async function listErVisits(
  context: SessionContext,
  filter: { scope?: "live" | "closed" | "all"; q?: string; level?: string } = {}
) {
  const scope = filter.scope ?? "live"
  return prisma.emergencyVisit.findMany({
    where: {
      ...orgScope(context),
      ...(scope === "live"
        ? { status: { in: [...LIVE_STATUSES] } }
        : scope === "closed"
          ? { status: { in: ["DISPOSED", "LEFT_WITHOUT_BEING_SEEN"] as const } }
          : {}),
      ...(filter.level ? { triageLevel: filter.level as never } : {}),
      ...(filter.q
        ? {
            OR: [
              { erNo: { contains: filter.q } },
              { chiefComplaint: { contains: filter.q } },
              { patient: { mrn: { contains: filter.q } } },
              { patient: { lastName: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    orderBy: { arrivalAt: "desc" },
    take: 100,
    select: {
      id: true,
      erNo: true,
      chiefComplaint: true,
      arrivalAt: true,
      arrivalMode: true,
      status: true,
      triageLevel: true,
      disposition: true,
      disposedAt: true,
      isMlc: true,
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      bay: { select: { code: true } },
    },
  })
}

export async function getErVisit(context: SessionContext, id: string) {
  const visit = await prisma.emergencyVisit.findFirst({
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
          phone: true,
          bloodGroup: true,
        },
      },
      bay: { select: { id: true, code: true, ward: { select: { id: true, name: true } } } },
      admission: { select: { id: true, admissionNo: true, status: true } },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          startedAt: true,
          status: true,
          vitals: {
            orderBy: { recordedAt: "desc" },
            take: 6,
            select: {
              id: true,
              recordedAt: true,
              temperatureC: true,
              pulse: true,
              respRate: true,
              systolic: true,
              diastolic: true,
              spo2: true,
            },
          },
          notes: {
            orderBy: { createdAt: "desc" },
            take: 5,
            select: { id: true, type: true, status: true, createdAt: true },
          },
          orders: {
            orderBy: { orderedAt: "desc" },
            take: 5,
            select: { id: true, type: true, status: true, summary: true },
          },
        },
      },
      triagedBy: { select: { name: true } },
      attending: { select: { name: true } },
      disposedBy: { select: { name: true } },
    },
  })
  if (!visit) return null

  return {
    ...visit,
    beyondTarget: minutesBeyondTarget(visit.triageLevel, visit.arrivalAt, new Date()),
  }
}

/** Counters for the ER header: how the department looks right now. */
export async function getErStats(context: SessionContext) {
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)

  const [live, today, admitted, left] = await Promise.all([
    prisma.emergencyVisit.count({
      where: { ...orgScope(context), status: { in: [...LIVE_STATUSES] } },
    }),
    prisma.emergencyVisit.count({
      where: { ...orgScope(context), arrivalAt: { gte: startOfDay } },
    }),
    prisma.emergencyVisit.count({
      where: {
        ...orgScope(context),
        arrivalAt: { gte: startOfDay },
        disposition: "ADMITTED",
      },
    }),
    prisma.emergencyVisit.count({
      where: {
        ...orgScope(context),
        arrivalAt: { gte: startOfDay },
        status: "LEFT_WITHOUT_BEING_SEEN",
      },
    }),
  ])

  return { live, today, admitted, leftWithoutBeingSeen: left }
}

export async function listErBays(context: SessionContext) {
  return prisma.bed.findMany({
    where: {
      ward: {
        facilityId: context.facilityId ?? undefined,
        type: "EMERGENCY",
        isActive: true,
      },
      isActive: true,
    },
    orderBy: [{ ward: { name: "asc" } }, { code: "asc" }],
    select: {
      id: true,
      code: true,
      status: true,
      ward: { select: { id: true, name: true } },
    },
  })
}

/** Everyone triaged today, by level — the department's acuity mix. */
export async function getErAcuityMix(context: SessionContext) {
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)

  const grouped = await prisma.emergencyVisit.groupBy({
    by: ["triageLevel"],
    where: { ...orgScope(context), arrivalAt: { gte: startOfDay } },
    _count: { _all: true },
  })

  return TRIAGE_LEVELS.map((level) => ({
    level,
    count: grouped.find((row) => row.triageLevel === level)?._count._all ?? 0,
  }))
}

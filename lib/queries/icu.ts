import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { earlyWarningScore, gcsSeverity, needsEscalation } from "@/lib/criticalcare/rules"

function orgScope(context: SessionContext) {
  return { organizationId: context.organizationId ?? "" }
}

/** The ICU board: who is in a critical-care bed and how they were last charted. */
export async function getIcuBoard(context: SessionContext) {
  const stays = await prisma.criticalCareStay.findMany({
    where: { ...orgScope(context), endedAt: null },
    orderBy: { startedAt: "asc" },
    select: {
      id: true,
      level: true,
      startedAt: true,
      ventilated: true,
      reason: true,
      dailyCharge: true,
      patient: {
        select: { id: true, mrn: true, firstName: true, lastName: true, dateOfBirth: true, gender: true },
      },
      bed: { select: { id: true, code: true, ward: { select: { name: true, type: true } } } },
      admission: { select: { id: true, admissionNo: true, admittedAt: true } },
      attending: { select: { name: true } },
      observations: {
        orderBy: { recordedAt: "desc" },
        take: 1,
        select: {
          recordedAt: true,
          respRate: true,
          spo2: true,
          systolic: true,
          pulse: true,
          temperatureC: true,
          gcsTotal: true,
          ventMode: true,
          fio2: true,
          urineOutputMl: true,
        },
      },
    },
  })

  const rows = stays.map((stay) => {
    const last = stay.observations[0] ?? null
    const warning = last
      ? earlyWarningScore({
          respRate: last.respRate,
          spo2: last.spo2,
          systolic: last.systolic,
          pulse: last.pulse,
          temperatureC: last.temperatureC ? Number(last.temperatureC) : null,
          oxygen: last.fio2 ?? null,
        })
      : null
    return {
      ...stay,
      lastObservation: last,
      warning,
      escalate: warning ? needsEscalation(warning) : false,
      gcsSeverity: gcsSeverity(last?.gcsTotal ?? null),
      hoursInUnit: Math.max(
        0,
        Math.round((Date.now() - stay.startedAt.getTime()) / 3_600_000)
      ),
    }
  })

  return {
    rows,
    counts: {
      total: rows.length,
      ventilated: rows.filter((row) => row.ventilated).length,
      escalating: rows.filter((row) => row.escalate).length,
      icu: rows.filter((row) => row.level === "ICU").length,
      hdu: rows.filter((row) => row.level === "HDU").length,
    },
  }
}

export async function getCriticalCareStay(context: SessionContext, id: string) {
  const stay = await prisma.criticalCareStay.findFirst({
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
      bed: { select: { id: true, code: true, ward: { select: { id: true, name: true, type: true } } } },
      admission: {
        select: {
          id: true,
          admissionNo: true,
          admittedAt: true,
          reason: true,
          status: true,
          ward: { select: { name: true } },
        },
      },
      attending: { select: { name: true } },
      observations: {
        orderBy: { recordedAt: "desc" },
        take: 72,
        include: { recordedBy: { select: { name: true } } },
      },
    },
  })
  if (!stay) return null

  const latest = stay.observations[0] ?? null
  const warning = latest
    ? earlyWarningScore({
        respRate: latest.respRate,
        spo2: latest.spo2,
        systolic: latest.systolic,
        pulse: latest.pulse,
        temperatureC: latest.temperatureC ? Number(latest.temperatureC) : null,
        oxygen: latest.fio2 ?? null,
      })
    : null

  return {
    ...stay,
    latest,
    warning,
    escalate: warning ? needsEscalation(warning) : false,
    gcsSeverity: gcsSeverity(latest?.gcsTotal ?? null),
  }
}

/** Open stays for one admission — the ICU card on the stay page. */
export async function getAdmissionCriticalCare(context: SessionContext, admissionId: string) {
  return prisma.criticalCareStay.findMany({
    where: { admissionId, ...orgScope(context) },
    orderBy: { startedAt: "desc" },
    select: {
      id: true,
      level: true,
      startedAt: true,
      endedAt: true,
      ventilated: true,
      dailyCharge: true,
      bed: { select: { code: true, ward: { select: { name: true } } } },
      _count: { select: { observations: true } },
    },
  })
}

export async function listIcuBeds(context: SessionContext) {
  return prisma.bed.findMany({
    where: {
      isActive: true,
      ward: {
        facilityId: context.facilityId ?? undefined,
        type: { in: ["ICU", "HDU"] },
        isActive: true,
      },
    },
    orderBy: [{ ward: { name: "asc" } }, { code: "asc" }],
    select: {
      id: true,
      code: true,
      status: true,
      dailyRate: true,
      ward: { select: { id: true, name: true, type: true } },
    },
  })
}

export async function getIcuStats(context: SessionContext) {
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)

  const [open, startedToday, closedToday, beds] = await Promise.all([
    prisma.criticalCareStay.count({ where: { ...orgScope(context), endedAt: null } }),
    prisma.criticalCareStay.count({
      where: { ...orgScope(context), startedAt: { gte: startOfDay } },
    }),
    prisma.criticalCareStay.count({
      where: { ...orgScope(context), endedAt: { gte: startOfDay } },
    }),
    prisma.bed.findMany({
      where: {
        isActive: true,
        ward: { facilityId: context.facilityId ?? undefined, type: { in: ["ICU", "HDU"] } },
      },
      select: { status: true },
    }),
  ])

  const total = beds.length
  const occupied = beds.filter((bed) => bed.status === "OCCUPIED").length
  return {
    open,
    startedToday,
    closedToday,
    beds: total,
    occupied,
    free: beds.filter((bed) => bed.status === "AVAILABLE").length,
    occupancy: total === 0 ? 0 : Math.round((occupied / total) * 100),
  }
}

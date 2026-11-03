import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { summariseLabOrder } from "@/lib/diagnostics/results"

function orgScope(context: SessionContext) {
  return { organizationId: context.organizationId ?? "" }
}

// ─── Laboratory ─────────────────────────────────────────────────────────────

export interface LabWorklistRow {
  id: string
  orderNo: string
  summary: string
  priority: string
  status: string
  orderedAt: Date
  patient: { id: string; mrn: string; name: string }
  orderedBy: { name: string } | null
  sample: { sampleNo: string; status: string; specimen: string } | null
  items: { status: string; flag: string | null }[]
  progress: ReturnType<typeof summariseLabOrder>
  criticalCount: number
}

export type LabScope = "pending" | "resulted" | "verified" | "today" | "all"

/** The lab bench: what is waiting for a sample, a result, or a signature. */
export async function listLabWorklist(
  context: SessionContext,
  filter: { scope?: LabScope; q?: string; priority?: string } = {}
): Promise<{ rows: LabWorklistRow[]; total: number }> {
  const scope = filter.scope ?? "pending"
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)

  const statusFilter =
    scope === "pending"
      ? { notIn: ["COMPLETED", "CANCELLED"] as const }
      : scope === "resulted"
        ? { in: ["IN_PROGRESS"] as const }
        : scope === "verified"
          ? { in: ["COMPLETED"] as const }
          : {}

  const rows = await prisma.clinicalOrder.findMany({
    where: {
      ...orgScope(context),
      type: "LAB",
      ...(filter.priority ? { priority: filter.priority as never } : {}),
      ...(scope === "today"
        ? { orderedAt: { gte: startOfDay } }
        : scope === "all"
          ? {}
          : { status: statusFilter as never }),
      ...(filter.q
        ? {
            OR: [
              { orderNo: { contains: filter.q } },
              { summary: { contains: filter.q } },
              { patient: { mrn: { contains: filter.q } } },
              { patient: { firstName: { contains: filter.q } } },
              { patient: { lastName: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    orderBy: [{ priority: "desc" }, { orderedAt: "asc" }],
    take: 100,
    select: {
      id: true,
      orderNo: true,
      summary: true,
      priority: true,
      status: true,
      orderedAt: true,
      patient: {
        select: { id: true, mrn: true, firstName: true, lastName: true },
      },
      orderedBy: { select: { name: true } },
      sample: { select: { sampleNo: true, status: true, specimen: true } },
      labItems: { select: { status: true, flag: true } },
      alerts: { where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } }, select: { id: true } },
    },
  })

  const total = await prisma.clinicalOrder.count({
    where: {
      ...orgScope(context),
      type: "LAB",
      ...(scope === "today"
        ? { orderedAt: { gte: startOfDay } }
        : scope === "all" || scope === "pending"
          ? {}
          : { status: statusFilter as never }),
    },
  })

  return {
    total,
    rows: rows.map((row) => ({
      id: row.id,
      orderNo: row.orderNo,
      summary: row.summary,
      priority: row.priority,
      status: row.status,
      orderedAt: row.orderedAt,
      patient: {
        id: row.patient.id,
        mrn: row.patient.mrn,
        name: `${row.patient.firstName} ${row.patient.lastName}`.trim(),
      },
      orderedBy: row.orderedBy,
      sample: row.sample,
      items: row.labItems,
      progress: summariseLabOrder(row.labItems),
      criticalCount: row.alerts.length,
    })),
  }
}

export async function getLabOrder(context: SessionContext, orderId: string) {
  const order = await prisma.clinicalOrder.findFirst({
    where: { id: orderId, ...orgScope(context) },
    include: {
      patient: {
        select: {
          id: true,
          mrn: true,
          firstName: true,
          lastName: true,
          dateOfBirth: true,
          gender: true,
        },
      },
      orderedBy: { select: { name: true } },
      encounter: { select: { id: true, encounterNo: true, type: true } },
      admission: { select: { id: true, admissionNo: true, ward: { select: { name: true } } } },
      sample: {
        include: {
          collectedBy: { select: { name: true } },
          receivedBy: { select: { name: true } },
        },
      },
      labItems: {
        orderBy: [{ category: "asc" }, { testName: "asc" }],
        include: {
          resultedBy: { select: { name: true } },
          verifiedBy: { select: { name: true } },
          alerts: { where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } }, select: { id: true } },
        },
      },
      alerts: {
        where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } },
        select: { id: true, message: true, raisedAt: true, status: true },
      },
    },
  })

  if (!order) return null
  return { ...order, progress: summariseLabOrder(order.labItems) }
}

export async function getLabCatalogue(context: SessionContext) {
  return prisma.labTest.findMany({
    where: orgScope(context),
    orderBy: [{ category: "asc" }, { name: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      specimen: true,
      resultKind: true,
      unit: true,
      refLow: true,
      refHigh: true,
      refText: true,
      criticalLow: true,
      criticalHigh: true,
      price: true,
      tatHours: true,
      isActive: true,
      _count: { select: { items: true } },
    },
  })
}

// ─── Imaging ────────────────────────────────────────────────────────────────

export type ImagingScope = "worklist" | "reported" | "all"

export async function listImagingWorklist(
  context: SessionContext,
  filter: { scope?: ImagingScope; q?: string } = {}
) {
  const scope = filter.scope ?? "worklist"

  const rows = await prisma.radiologyStudy.findMany({
    where: {
      order: { ...orgScope(context) },
      ...(scope === "worklist"
        ? { status: { in: ["REQUESTED", "SCHEDULED", "PERFORMED"] as const } }
        : scope === "reported"
          ? { status: { in: ["REPORTED", "VERIFIED"] as const } }
          : {}),
      ...(filter.q
        ? {
            OR: [
              { examName: { contains: filter.q } },
              { order: { orderNo: { contains: filter.q } } },
              { order: { patient: { mrn: { contains: filter.q } } } },
              { order: { patient: { firstName: { contains: filter.q } } } },
              { order: { patient: { lastName: { contains: filter.q } } } },
            ],
          }
        : {}),
    },
    orderBy: [{ status: "asc" }, { scheduledFor: "asc" }, { createdAt: "asc" }],
    take: 100,
    select: {
      id: true,
      examName: true,
      examCode: true,
      modality: true,
      bodyPart: true,
      status: true,
      scheduledFor: true,
      performedAt: true,
      reportedAt: true,
      isCritical: true,
      createdAt: true,
      order: {
        select: {
          id: true,
          orderNo: true,
          priority: true,
          orderedAt: true,
          patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        },
      },
      alerts: { where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } }, select: { id: true } },
    },
  })

  return rows
}

export async function getStudy(context: SessionContext, studyId: string) {
  return prisma.radiologyStudy.findFirst({
    where: { id: studyId, order: { ...orgScope(context) } },
    include: {
      exam: { select: { preparation: true, price: true, tatHours: true } },
      performedBy: { select: { name: true } },
      reportedBy: { select: { name: true } },
      order: {
        include: {
          patient: {
            select: {
              id: true,
              mrn: true,
              firstName: true,
              lastName: true,
              dateOfBirth: true,
              gender: true,
            },
          },
          orderedBy: { select: { name: true } },
          encounter: { select: { id: true, encounterNo: true, type: true } },
          admission: { select: { id: true, admissionNo: true } },
        },
      },
      alerts: {
        where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } },
        select: { id: true, message: true, raisedAt: true, status: true },
      },
    },
  })
}

export async function getImagingCatalogue(context: SessionContext) {
  return prisma.radiologyExam.findMany({
    where: orgScope(context),
    orderBy: [{ modality: "asc" }, { name: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      modality: true,
      bodyPart: true,
      preparation: true,
      price: true,
      tatHours: true,
      isActive: true,
      _count: { select: { studies: true } },
    },
  })
}

// ─── Critical alerts ────────────────────────────────────────────────────────

export async function listCriticalAlerts(
  context: SessionContext,
  filter: { status?: "open" | "closed" | "all" } = {}
) {
  const status = filter.status ?? "open"
  return prisma.criticalAlert.findMany({
    where: {
      ...orgScope(context),
      ...(status === "open"
        ? { status: { in: ["OPEN", "ACKNOWLEDGED"] as const } }
        : status === "closed"
          ? { status: "CLOSED" }
          : {}),
    },
    orderBy: [{ status: "asc" }, { raisedAt: "desc" }],
    take: 50,
    select: {
      id: true,
      message: true,
      status: true,
      raisedAt: true,
      acknowledgedAt: true,
      acknowledgement: true,
      acknowledgedBy: { select: { name: true } },
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      order: { select: { id: true, orderNo: true, type: true } },
      study: { select: { id: true, examName: true } },
    },
  })
}

// ─── Patient-facing rollups ─────────────────────────────────────────────────

/**
 * Everything diagnostics about one patient: recent lab orders with their flagged
 * items, signed imaging reports and any open critical alerts. Used by the patient
 * 360 page and the encounter chart.
 */
export async function getPatientDiagnostics(
  context: SessionContext,
  patientId: string,
  filter: { encounterId?: string; limit?: number } = {}
) {
  const limit = filter.limit ?? 12

  const [labOrders, studies, alerts] = await Promise.all([
    prisma.clinicalOrder.findMany({
      where: {
        ...orgScope(context),
        patientId,
        type: "LAB",
        ...(filter.encounterId ? { encounterId: filter.encounterId } : {}),
      },
      orderBy: { orderedAt: "desc" },
      take: limit,
      select: {
        id: true,
        orderNo: true,
        summary: true,
        priority: true,
        status: true,
        orderedAt: true,
        labItems: {
          orderBy: { testName: "asc" },
          select: {
            id: true,
            testName: true,
            unit: true,
            value: true,
            valueText: true,
            resultKind: true,
            refLow: true,
            refHigh: true,
            refText: true,
            flag: true,
            status: true,
          },
        },
      },
    }),
    prisma.radiologyStudy.findMany({
      where: {
        order: {
          ...orgScope(context),
          patientId,
          ...(filter.encounterId ? { encounterId: filter.encounterId } : {}),
        },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        examName: true,
        modality: true,
        status: true,
        impression: true,
        findings: true,
        isCritical: true,
        reportedAt: true,
        order: { select: { orderNo: true, id: true } },
      },
    }),
    prisma.criticalAlert.findMany({
      where: {
        ...orgScope(context),
        patientId,
        status: { in: ["OPEN", "ACKNOWLEDGED"] as const },
      },
      orderBy: { raisedAt: "desc" },
      select: { id: true, message: true, raisedAt: true, status: true },
    }),
  ])

  return { labOrders, studies, alerts }
}

/** Counters for the worklist headers and the clinical dashboard. */
export async function getDiagnosticsStats(context: SessionContext) {
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)

  const [
    awaitingSample,
    awaitingResult,
    awaitingVerification,
    imagingPending,
    reportedToday,
    openAlerts,
    criticalAlertsToday,
  ] = await Promise.all([
    prisma.labSample.count({
      where: { order: { ...orgScope(context) }, status: "PENDING" },
    }),
    prisma.labOrderItem.count({
      where: { order: { ...orgScope(context) }, status: { in: ["COLLECTED", "IN_PROGRESS"] } },
    }),
    prisma.labOrderItem.count({
      where: { order: { ...orgScope(context) }, status: "RESULTED" },
    }),
    prisma.radiologyStudy.count({
      where: {
        order: { ...orgScope(context) },
        status: { in: ["REQUESTED", "SCHEDULED", "PERFORMED"] },
      },
    }),
    prisma.radiologyStudy.count({
      where: {
        order: { ...orgScope(context) },
        reportedAt: { gte: startOfDay },
      },
    }),
    prisma.criticalAlert.count({
      where: { ...orgScope(context), status: { in: ["OPEN", "ACKNOWLEDGED"] } },
    }),
    prisma.criticalAlert.count({
      where: { ...orgScope(context), raisedAt: { gte: startOfDay } },
    }),
  ])

  return {
    awaitingSample,
    awaitingResult,
    awaitingVerification,
    imagingPending,
    reportedToday,
    openAlerts,
    criticalAlertsToday,
  }
}

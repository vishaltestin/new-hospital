import type { SessionContext } from "@/lib/auth/session"
import { prisma } from "@/lib/prisma"

/**
 * Command-centre rollups for the dashboard. Every block is computed only when
 * the session holds the permission that would let it open the underlying
 * module, so the dashboard never reveals a number the user could not drill
 * into.
 */

export type AttentionTone = "danger" | "warning" | "info" | "neutral"

export interface AttentionItem {
  key: string
  label: string
  detail: string
  count: number
  href: string
  tone: AttentionTone
  module: string
}

function startOfToday() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  return start
}

export async function getMyDoctorProfileId(context: SessionContext) {
  const profile = await prisma.doctorProfile.findFirst({
    where: { userId: context.userId, isActive: true },
    select: { id: true },
  })
  return profile?.id ?? null
}

/**
 * Work that is waiting on somebody right now, ordered by clinical risk first
 * and administrative backlog second. Zero-count items are dropped.
 */
export async function getAttentionItems(
  context: SessionContext
): Promise<AttentionItem[]> {
  const org = { organizationId: context.organizationId ?? "" }
  const can = context.can
  const now = new Date()
  const expiryHorizon = new Date(now.getTime() + 60 * 86_400_000)

  const tasks: Promise<AttentionItem | null>[] = []

  const push = (
    enabled: boolean,
    run: () => Promise<number>,
    build: (count: number) => Omit<AttentionItem, "count">
  ) => {
    if (!enabled) return
    tasks.push(
      run()
        .then((count) => (count > 0 ? { ...build(count), count } : null))
        .catch(() => null)
    )
  }

  push(
    can("lab:read") || can("emr:read"),
    () =>
      prisma.criticalAlert.count({
        where: { ...org, status: "OPEN" },
      }),
    (count) => ({
      key: "critical-alerts",
      label: "Critical results unacknowledged",
      detail: `${count === 1 ? "A value" : "Values"} past critical limits awaiting a clinician`,
      href: "/lab",
      tone: "danger",
      module: "Laboratory",
    })
  )

  push(
    can("emergency:read"),
    () =>
      prisma.emergencyVisit.count({
        where: {
          ...org,
          triageLevel: null,
          status: { in: ["WAITING", "TRIAGED", "IN_TREATMENT", "OBSERVATION"] },
        },
      }),
    (count) => ({
      key: "er-untriaged",
      label: "ER arrivals awaiting triage",
      detail: "Untriaged patients in the emergency department",
      href: "/emergency",
      tone: "danger",
      module: "Emergency",
    })
  )

  push(
    can("nursing:read"),
    () =>
      prisma.shiftHandover.count({
        where: { ...org, status: "DRAFT" },
      }),
    (count) => ({
      key: "handovers",
      label: "Shift handovers pending",
      detail: "Handovers not yet acknowledged by the incoming nurse",
      href: "/nursing",
      tone: "warning",
      module: "Nursing",
    })
  )

  push(
    can("emr:read"),
    () =>
      prisma.clinicalNote.count({
        where: {
          status: "DRAFT",
          ...(context.can("emr:sign") ? { authorId: context.userId } : {}),
          encounter: { ...org },
        },
      }),
    (count) => ({
      key: "draft-notes",
      label: "Unsigned clinical notes",
      detail: "Drafts block encounter closure and discharge",
      href: "/emr",
      tone: "warning",
      module: "Medical records",
    })
  )

  push(
    can("lab:read"),
    () =>
      prisma.labOrderItem.count({
        where: { order: { ...org }, status: "RESULTED" },
      }),
    (count) => ({
      key: "lab-verify",
      label: "Lab results awaiting verification",
      detail: "Entered values that need a second-person sign-off",
      href: "/lab?scope=resulted",
      tone: "info",
      module: "Laboratory",
    })
  )

  push(
    can("ipd:read") || can("housekeeping:read"),
    () =>
      prisma.bed.count({
        where: {
          status: "CLEANING",
          isActive: true,
          ward: { facilityId: context.facilityId ?? undefined, isActive: true },
        },
      }),
    (count) => ({
      key: "beds-cleaning",
      label: "Beds awaiting turnover",
      detail: "Discharged beds that housekeeping has not released",
      href: can("housekeeping:read") ? "/housekeeping" : "/ipd",
      tone: "info",
      module: "Beds",
    })
  )

  push(
    can("pharmacy:read"),
    () =>
      prisma.drugBatch.count({
        where: {
          drug: { ...org },
          isActive: true,
          quantity: { gt: 0 },
          expiryDate: { gte: now, lte: expiryHorizon },
        },
      }),
    (count) => ({
      key: "expiring",
      label: "Drug batches expiring in 60 days",
      detail: "Move to the front of the shelf or return to vendor",
      href: "/pharmacy/stock",
      tone: "warning",
      module: "Pharmacy",
    })
  )

  push(
    can("pharmacy:read"),
    () =>
      prisma.drugBatch.count({
        where: {
          drug: { ...org },
          isActive: true,
          quantity: { gt: 0, lte: 20 },
          expiryDate: { gte: now },
        },
      }),
    (count) => ({
      key: "low-stock",
      label: "Low-stock drug batches",
      detail: "Batches at or below 20 units on hand",
      href: "/pharmacy/stock",
      tone: "warning",
      module: "Pharmacy",
    })
  )

  push(
    can("billing:read"),
    () =>
      prisma.invoice.count({
        where: {
          ...org,
          status: { in: ["ISSUED", "PARTIALLY_PAID"] },
          dueDate: { lt: startOfToday() },
          balanceAmount: { gt: 0 },
        },
      }),
    (count) => ({
      key: "overdue",
      label: "Overdue invoices",
      detail: "Open balances past their due date",
      href: "/billing?scope=unpaid",
      tone: "warning",
      module: "Billing",
    })
  )

  push(
    can("hr:leave"),
    () =>
      prisma.leaveRequest.count({
        where: { ...org, status: "PENDING" },
      }),
    (count) => ({
      key: "leave",
      label: "Leave requests to decide",
      detail: "Applications waiting for an approver",
      href: "/hr/leave",
      tone: "neutral",
      module: "HR",
    })
  )

  push(
    can("procurement:read"),
    () =>
      prisma.purchaseRequisition.count({
        where: { ...org, status: "SUBMITTED" },
      }),
    (count) => ({
      key: "requisitions",
      label: "Purchase requisitions to approve",
      detail: "Submitted indents awaiting approval",
      href: "/procurement",
      tone: "neutral",
      module: "Procurement",
    })
  )

  push(
    can("maintenance:read"),
    () =>
      prisma.maintenanceRequest.count({
        where: { ...org, status: { in: ["REPORTED", "TRIAGED"] } },
      }),
    (count) => ({
      key: "maintenance",
      label: "Open maintenance tickets",
      detail: "Reported faults not yet being worked",
      href: "/maintenance",
      tone: "neutral",
      module: "Maintenance",
    })
  )

  const results = await Promise.all(tasks)
  return results.filter((item): item is AttentionItem => item !== null)
}

/** Today's admissions and discharges, newest first, for the activity rail. */
export async function getRecentInpatientMovements(context: SessionContext) {
  const facilityScope = context.facilityId ? { facilityId: context.facilityId } : {}
  const since = new Date(Date.now() - 3 * 86_400_000)
  const rows = await prisma.admission.findMany({
    where: {
      ...facilityScope,
      OR: [{ admittedAt: { gte: since } }, { dischargedAt: { gte: since } }],
    },
    orderBy: { updatedAt: "desc" },
    take: 6,
    select: {
      id: true,
      admissionNo: true,
      status: true,
      admittedAt: true,
      dischargedAt: true,
      patient: { select: { id: true, firstName: true, lastName: true, mrn: true } },
      bed: { select: { code: true, ward: { select: { name: true } } } },
    },
  })
  return rows
}

import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import {
  ageingBucket,
  claimOutstanding,
  invoiceBalance,
  round2,
  summariseCollections,
  toNumber,
} from "@/lib/billing/money"

function orgScope(context: SessionContext) {
  return { organizationId: context.organizationId ?? "" }
}

export type BillingScope = "open" | "today" | "unpaid" | "draft" | "all"

export async function listInvoices(
  context: SessionContext,
  filter: { scope?: BillingScope; q?: string } = {}
) {
  const scope = filter.scope ?? "open"
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)

  return prisma.invoice.findMany({
    where: {
      ...orgScope(context),
      ...(scope === "open"
        ? { status: { in: ["ISSUED", "PARTIALLY_PAID"] as const } }
        : scope === "unpaid"
          ? {
              status: { in: ["ISSUED", "PARTIALLY_PAID"] as const },
              balanceAmount: { gt: 0 },
            }
          : scope === "draft"
            ? { status: "DRAFT" as const }
            : scope === "today"
              ? { issuedAt: { gte: startOfDay } }
              : {}),
      ...(filter.q
        ? {
            OR: [
              { invoiceNo: { contains: filter.q } },
              { patient: { mrn: { contains: filter.q } } },
              { patient: { firstName: { contains: filter.q } } },
              { patient: { lastName: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
    take: 100,
    select: {
      id: true,
      invoiceNo: true,
      type: true,
      status: true,
      subtotal: true,
      discountAmount: true,
      taxAmount: true,
      totalAmount: true,
      paidAmount: true,
      insuranceAmount: true,
      balanceAmount: true,
      issuedAt: true,
      createdAt: true,
      dueDate: true,
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      admission: { select: { id: true, admissionNo: true } },
      encounter: { select: { id: true, encounterNo: true } },
      _count: { select: { items: true, payments: true, claims: true } },
    },
  })
}

export async function getInvoice(context: SessionContext, id: string) {
  const invoice = await prisma.invoice.findFirst({
    where: { id, ...orgScope(context) },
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
        },
      },
      encounter: { select: { id: true, encounterNo: true } },
      admission: {
        select: {
          id: true,
          admissionNo: true,
          admittedAt: true,
          dischargedAt: true,
          ward: { select: { name: true } },
        },
      },
      createdBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      discountApprovedBy: { select: { name: true } },
      items: { orderBy: { createdAt: "asc" } },
      payments: {
        orderBy: { receivedAt: "desc" },
        include: { receivedBy: { select: { name: true } } },
      },
      allocations: {
        orderBy: { createdAt: "asc" },
        include: {
          payment: {
            select: {
              id: true,
              paymentNo: true,
              method: true,
              isAdvance: true,
              receivedAt: true,
            },
          },
        },
      },
      claims: {
        orderBy: { createdAt: "desc" },
        include: { policy: { select: { insurerName: true, policyNo: true } } },
      },
      enrollments: { include: { package: { select: { name: true, code: true } } } },
    },
  })

  if (!invoice) return null

  const balance = invoiceBalance({
    total: toNumber(invoice.totalAmount),
    paid: toNumber(invoice.paidAmount),
    insurance: toNumber(invoice.insuranceAmount),
  })

  const refunds = await prisma.refund.findMany({
    where: { organizationId: context.organizationId ?? undefined, invoiceId: invoice.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      refundNo: true,
      amount: true,
      status: true,
      reason: true,
      createdAt: true,
      processedAt: true,
    },
  })

  return {
    ...invoice,
    refunds,
    balance,
    ageing: ageingBucket(invoice.dueDate, new Date()),
    claims: invoice.claims.map((claim) => ({
      ...claim,
      outstanding: claimOutstanding({
        claimedAmount: toNumber(claim.claimedAmount),
        approvedAmount: toNumber(claim.approvedAmount),
        settledAmount: toNumber(claim.settledAmount),
      }),
    })),
  }
}

export async function getBillingStats(context: SessionContext) {
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)

  const [todayPayments, open, unbilled, claims, invoicesToday] = await Promise.all([
    prisma.payment.findMany({
      where: {
        ...orgScope(context),
        status: "COMPLETED",
        receivedAt: { gte: startOfDay },
      },
      select: { amount: true, method: true },
    }),
    prisma.invoice.findMany({
      where: {
        ...orgScope(context),
        status: { in: ["ISSUED", "PARTIALLY_PAID"] },
      },
      select: { balanceAmount: true, totalAmount: true, dueDate: true },
    }),
    prisma.serviceCharge.aggregate({
      where: { ...orgScope(context), status: "UNBILLED" },
      _count: { id: true },
      _sum: { netAmount: true },
    }),
    prisma.insuranceClaim.findMany({
      where: {
        ...orgScope(context),
        status: {
          in: [
            "DRAFT",
            "PRE_AUTH_PENDING",
            "PRE_AUTH_APPROVED",
            "SUBMITTED",
            "UNDER_REVIEW",
          ],
        },
      },
      select: { claimedAmount: true },
    }),
    prisma.invoice.count({
      where: { ...orgScope(context), issuedAt: { gte: startOfDay } },
    }),
  ])

  const collected = todayPayments.reduce((sum, row) => sum + toNumber(row.amount), 0)
  const outstanding = open.reduce((sum, row) => sum + toNumber(row.balanceAmount), 0)
  const now = new Date()
  const overdue = open.filter(
    (row) => ageingBucket(row.dueDate, now) !== "current" && toNumber(row.balanceAmount) > 0
  ).length

  return {
    collectedToday: collected,
    collectionsByMethod: summariseCollections(
      todayPayments.map((row) => ({ amount: toNumber(row.amount), method: row.method }))
    ),
    invoicesToday,
    openInvoices: open.length,
    outstanding,
    overdue,
    unbilledCount: unbilled._count.id,
    unbilledAmount: toNumber(unbilled._sum.netAmount ?? 0),
    claimsPending: claims.length,
    claimsAmount: claims.reduce((sum, row) => sum + toNumber(row.claimedAmount), 0),
  }
}

/** Charges that no invoice has picked up yet. */
export async function listUnbilledCharges(
  context: SessionContext,
  filter: { patientId?: string; q?: string; limit?: number } = {}
) {
  const charges = await prisma.serviceCharge.findMany({
    where: {
      ...orgScope(context),
      status: "UNBILLED",
      ...(filter.patientId ? { patientId: filter.patientId } : {}),
      ...(filter.q
        ? {
            OR: [
              { description: { contains: filter.q } },
              { patient: { mrn: { contains: filter.q } } },
              { patient: { firstName: { contains: filter.q } } },
              { patient: { lastName: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    orderBy: [{ serviceDate: "asc" }],
    take: filter.limit ?? 200,
    select: {
      id: true,
      sourceType: true,
      description: true,
      quantity: true,
      unitPrice: true,
      taxRate: true,
      netAmount: true,
      serviceDate: true,
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      encounter: { select: { id: true, encounterNo: true } },
      admission: { select: { id: true, admissionNo: true } },
    },
  })

  const groups = new Map<
    string,
    {
      patientId: string
      patientName: string
      mrn: string
      admissionId: string | null
      admissionNo: string | null
      encounterId: string | null
      chargeIds: string[]
      total: number
      charges: typeof charges
    }
  >()

  for (const charge of charges) {
    const key = charge.patient.id
    const current = groups.get(key) ?? {
      patientId: key,
      patientName: `${charge.patient.firstName} ${charge.patient.lastName}`.trim(),
      mrn: charge.patient.mrn,
      admissionId: charge.admission?.id ?? null,
      admissionNo: charge.admission?.admissionNo ?? null,
      encounterId: charge.encounter?.id ?? null,
      chargeIds: [],
      total: 0,
      charges: [],
    }
    current.chargeIds.push(charge.id)
    current.charges.push(charge)
    current.total = round2(current.total + toNumber(charge.netAmount))
    if (!current.admissionNo && charge.admission) {
      current.admissionId = charge.admission.id
      current.admissionNo = charge.admission.admissionNo
    }
    groups.set(key, current)
  }

  const grouped = [...groups.values()].sort((a, b) => b.total - a.total)

  return {
    charges,
    groups: grouped,
    patients: grouped.map((group) => ({
      patientId: group.patientId,
      name: group.patientName,
      mrn: group.mrn,
      charges: group.charges.length,
      amount: group.total,
    })),
    total: round2(charges.reduce((sum, charge) => sum + toNumber(charge.netAmount), 0)),
  }
}

/** Everything the chart needs: what is unbilled and what has been billed. */
export async function getEncounterBilling(
  context: SessionContext,
  filter: { encounterId?: string; admissionId?: string; patientId: string }
) {
  const scope = filter.encounterId
    ? { encounterId: filter.encounterId }
    : filter.admissionId
      ? { admissionId: filter.admissionId }
      : { patientId: filter.patientId }

  const [unbilled, invoices] = await Promise.all([
    prisma.serviceCharge.findMany({
      where: { ...orgScope(context), status: "UNBILLED", ...scope },
      orderBy: { serviceDate: "asc" },
      select: {
        id: true,
        sourceType: true,
        description: true,
        quantity: true,
        netAmount: true,
        serviceDate: true,
      },
    }),
    prisma.invoice.findMany({
      where: { ...orgScope(context), ...scope, status: { not: "CANCELLED" } },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        invoiceNo: true,
        status: true,
        totalAmount: true,
        paidAmount: true,
        balanceAmount: true,
        issuedAt: true,
        createdAt: true,
      },
    }),
  ])

  return {
    unbilled,
    unbilledTotal: unbilled.reduce((sum, charge) => sum + toNumber(charge.netAmount), 0),
    invoices,
    billedTotal: invoices.reduce((sum, invoice) => sum + toNumber(invoice.totalAmount), 0),
    balanceTotal: invoices.reduce((sum, invoice) => sum + toNumber(invoice.balanceAmount), 0),
  }
}

/** The patient's money story: advances, invoices, refunds. */
export async function getPatientLedger(context: SessionContext, patientId: string) {
  const [invoices, payments, refunds, unbilled] = await Promise.all([
    prisma.invoice.findMany({
      where: { ...orgScope(context), patientId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        invoiceNo: true,
        type: true,
        status: true,
        totalAmount: true,
        paidAmount: true,
        balanceAmount: true,
        insuranceAmount: true,
        issuedAt: true,
        createdAt: true,
      },
    }),
    prisma.payment.findMany({
      where: { ...orgScope(context), patientId, status: "COMPLETED" },
      orderBy: { receivedAt: "desc" },
      take: 20,
      select: {
        id: true,
        paymentNo: true,
        amount: true,
        method: true,
        isAdvance: true,
        unappliedAmount: true,
        receivedAt: true,
        invoice: { select: { id: true, invoiceNo: true } },
      },
    }),
    prisma.refund.findMany({
      where: { ...orgScope(context), patientId },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        refundNo: true,
        amount: true,
        status: true,
        createdAt: true,
        payment: { select: { paymentNo: true } },
      },
    }),
    prisma.serviceCharge.aggregate({
      where: { ...orgScope(context), patientId, status: "UNBILLED" },
      _count: { id: true },
      _sum: { netAmount: true },
    }),
  ])

  const advanceAvailable = payments
    .filter((payment) => payment.isAdvance)
    .reduce((sum, payment) => sum + toNumber(payment.unappliedAmount), 0)
  const outstanding = invoices.reduce((sum, invoice) => sum + toNumber(invoice.balanceAmount), 0)

  return {
    invoices,
    payments,
    refunds,
    advanceAvailable,
    outstanding,
    unbilledCount: unbilled._count.id,
    unbilledAmount: toNumber(unbilled._sum.netAmount ?? 0),
  }
}

// ─── Price list ─────────────────────────────────────────────────────────────

export async function listTariffs(
  context: SessionContext,
  filter: { q?: string; category?: string } = {}
) {
  return prisma.serviceTariff.findMany({
    where: {
      ...orgScope(context),
      ...(filter.category ? { category: filter.category as never } : {}),
      ...(filter.q
        ? {
            OR: [
              { code: { contains: filter.q } },
              { name: { contains: filter.q } },
            ],
          }
        : {}),
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    take: 300,
    include: { department: { select: { name: true } } },
  })
}

export async function getActiveTariffs(context: SessionContext) {
  return prisma.serviceTariff.findMany({
    where: { ...orgScope(context), isActive: true },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    select: { id: true, code: true, name: true, category: true, price: true, gstRate: true },
  })
}

// ─── Insurance ──────────────────────────────────────────────────────────────

export async function listClaims(
  context: SessionContext,
  filter: { status?: "open" | "settled" | "all"; q?: string } = {}
) {
  const status = filter.status ?? "open"
  const claims = await prisma.insuranceClaim.findMany({
    where: {
      ...orgScope(context),
      ...(status === "open"
        ? {
            status: {
              in: [
                "DRAFT",
                "PRE_AUTH_PENDING",
                "PRE_AUTH_APPROVED",
                "SUBMITTED",
                "UNDER_REVIEW",
                "APPROVED",
                "PARTIALLY_APPROVED",
              ] as const,
            },
          }
        : status === "settled"
          ? { status: { in: ["SETTLED", "REJECTED"] as const } }
          : {}),
      ...(filter.q
        ? {
            OR: [
              { claimNo: { contains: filter.q } },
              { preAuthNo: { contains: filter.q } },
              { patient: { mrn: { contains: filter.q } } },
              { patient: { lastName: { contains: filter.q } } },
              { policy: { insurerName: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }],
    take: 100,
    select: {
      id: true,
      claimNo: true,
      status: true,
      preAuthNo: true,
      claimedAmount: true,
      approvedAmount: true,
      settledAmount: true,
      createdAt: true,
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      invoice: { select: { id: true, invoiceNo: true, totalAmount: true } },
      policy: { select: { insurerName: true, tpaName: true, policyNo: true } },
    },
  })

  return claims.map((claim) => ({
    ...claim,
    outstanding: claimOutstanding({
      claimedAmount: toNumber(claim.claimedAmount),
      approvedAmount: toNumber(claim.approvedAmount),
      settledAmount: toNumber(claim.settledAmount),
    }),
  }))
}

export async function getClaim(context: SessionContext, id: string) {
  const claim = await prisma.insuranceClaim.findFirst({
    where: { id, ...orgScope(context) },
    include: {
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      invoice: {
        select: {
          id: true,
          invoiceNo: true,
          totalAmount: true,
          balanceAmount: true,
          insuranceAmount: true,
          status: true,
          items: { select: { id: true, description: true, lineTotal: true } },
        },
      },
      policy: true,
      createdBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
    },
  })
  if (!claim) return null

  return {
    ...claim,
    outstanding: claimOutstanding({
      claimedAmount: toNumber(claim.claimedAmount),
      approvedAmount: toNumber(claim.approvedAmount),
      settledAmount: toNumber(claim.settledAmount),
    }),
  }
}

export async function listPolicies(
  context: SessionContext,
  filter: { q?: string; patientId?: string } = {}
) {
  return prisma.insurancePolicy.findMany({
    where: {
      ...orgScope(context),
      ...(filter.patientId ? { patientId: filter.patientId } : {}),
      ...(filter.q
        ? {
            OR: [
              { policyNo: { contains: filter.q } },
              { insurerName: { contains: filter.q } },
              { patient: { mrn: { contains: filter.q } } },
              { patient: { lastName: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }],
    take: 100,
    select: {
      id: true,
      policyNo: true,
      insurerName: true,
      tpaName: true,
      validFrom: true,
      validTo: true,
      sumInsured: true,
      copayPercent: true,
      status: true,
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      _count: { select: { claims: true } },
    },
  })
}

// ─── Packages ───────────────────────────────────────────────────────────────

export async function listPackages(context: SessionContext) {
  return prisma.package.findMany({
    where: orgScope(context),
    orderBy: [{ isActive: "desc" }, { price: "asc" }],
    include: { _count: { select: { enrollments: true } } },
  })
}

export async function listEnrollments(context: SessionContext) {
  return prisma.packageEnrollment.findMany({
    where: orgScope(context),
    orderBy: { startsAt: "desc" },
    take: 100,
    select: {
      id: true,
      status: true,
      price: true,
      startsAt: true,
      endsAt: true,
      consumedAmount: true,
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      package: { select: { id: true, name: true, code: true, kind: true } },
      invoice: { select: { id: true, invoiceNo: true } },
    },
  })
}

export async function getBillingOverviewByMethod(context: SessionContext) {
  const since = new Date()
  since.setDate(since.getDate() - 30)
  const payments = await prisma.payment.findMany({
    where: { ...orgScope(context), status: "COMPLETED", receivedAt: { gte: since } },
    select: { amount: true, method: true },
  })
  return summariseCollections(
    payments.map((payment) => ({ amount: toNumber(payment.amount), method: payment.method }))
  )
}

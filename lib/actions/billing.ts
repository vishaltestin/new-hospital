"use server"

/**
 * Revenue-cycle actions — charges, invoices, money in, money back, insurance.
 *
 * The rules that matter:
 *
 *   • A charge is written when the service happens; an invoice only groups
 *     charges. Nothing is priced twice and nothing is invented at the counter.
 *   • Invoice totals are computed server-side from the stored lines with
 *     `lib/billing/money.ts`; the client never sends an amount that is trusted.
 *   • Money moves in one direction only: payments settle invoices through
 *     `PaymentAllocation`, so "what is still owed" is a sum, not a flag.
 *   • A discount past the approval threshold needs `billing:approve`, and a
 *     refund needs approval before it is paid out.
 *   • Insurance settles against the invoice as `insuranceAmount`, which is
 *     separate from cash so the counter's day-close still balances.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import {
  advanceSchema,
  applyAdvanceSchema,
  bedAccrualSchema,
  claimDecisionSchema,
  claimSchema,
  discountSchema,
  enrollmentSchema,
  invoiceIdSchema,
  invoiceLineSchema,
  invoiceSchema,
  manualChargeSchema,
  packageSchema,
  paymentSchema,
  policySchema,
  refundDecisionSchema,
  refundSchema,
  tariffSchema,
  voidInvoiceSchema,
} from "@/lib/validation/billing"
import {
  claimOutstanding,
  copaySplit,
  gstSplit,
  invoiceBalance,
  invoiceDiscount,
  invoiceStatusFrom,
  invoiceTotals,
  lineTotals,
  requiresDiscountApproval,
  round2,
  toNumber,
} from "@/lib/billing/money"
import { accrueBedNights, createCharge } from "@/lib/billing/charges"
import { withTx } from "@/lib/db/tx"
import { ConflictError, ValidationError } from "@/lib/errors"

const DAY_MS = 86_400_000

function revalidateBilling(input: {
  invoiceId?: string
  patientId?: string
  encounterId?: string | null
  admissionId?: string | null
  claimId?: string
}) {
  revalidatePath("/billing")
  revalidatePath("/billing/charges")
  revalidatePath("/insurance")
  if (input.invoiceId) revalidatePath(`/billing/${input.invoiceId}`)
  if (input.claimId) revalidatePath(`/insurance/${input.claimId}`)
  if (input.patientId) revalidatePath(`/patients/${input.patientId}`)
  if (input.encounterId) revalidatePath(`/encounters/${input.encounterId}`)
  if (input.admissionId) revalidatePath(`/ipd/${input.admissionId}`)
}

/** The facility a charge belongs to: the patient's, falling back to the biller's. */
function facilityFor(
  patientFacilityId: string | null,
  contextFacilityId: string | null
): string | null {
  return patientFacilityId ?? contextFacilityId
}

// ─── Price list ─────────────────────────────────────────────────────────────

export const upsertTariff = protectedAction<unknown, { id: string }>(
  "package:manage",
  async (context, input) => {
    const parsed = tariffSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId) {
      return actionError("Your account is not attached to an organisation.", {
        code: "FORBIDDEN",
      })
    }

    const clash = await prisma.serviceTariff.findFirst({
      where: {
        organizationId: context.organizationId,
        code: data.code,
        ...(data.id ? { id: { not: data.id } } : {}),
      },
      select: { id: true },
    })
    if (clash) return actionError("That tariff code is already in use.", { code: "CONFLICT" })

    const tariff = data.id
      ? await prisma.serviceTariff.update({
          where: { id: data.id },
          data: {
            code: data.code,
            name: data.name,
            category: data.category,
            price: data.price,
            gstRate: data.gstRate,
            hsnCode: data.hsnCode ?? null,
            departmentId: data.departmentId ?? null,
            isActive: data.isActive,
            notes: data.notes ?? null,
          },
          select: { id: true },
        })
      : await prisma.serviceTariff.create({
          data: {
            organizationId: context.organizationId,
            code: data.code,
            name: data.name,
            category: data.category,
            price: data.price,
            gstRate: data.gstRate,
            hsnCode: data.hsnCode ?? null,
            departmentId: data.departmentId ?? null,
            isActive: data.isActive,
            notes: data.notes ?? null,
          },
          select: { id: true },
        })

    revalidatePath("/billing/tariffs")
    return actionOk(tariff, data.id ? "Tariff updated" : "Tariff added")
  }
)

// ─── Charges ────────────────────────────────────────────────────────────────

export const captureCharge = protectedAction<unknown, { id: string }>(
  "billing:create",
  async (context, input) => {
    const parsed = manualChargeSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const patient = await prisma.patient.findUnique({
      where: { id: data.patientId },
      select: { id: true, facilityId: true },
    })
    if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })
    const facilityId = facilityFor(patient.facilityId, context.facilityId)
    if (!facilityId) {
      return actionError("This patient has no facility to bill against.", { code: "CONFLICT" })
    }

    const charge = await createCharge(prisma, {
      organizationId: context.organizationId,
      facilityId,
      patientId: patient.id,
      encounterId: data.encounterId ?? null,
      admissionId: data.admissionId ?? null,
      sourceType: data.sourceType,
      tariffId: data.tariffId ?? null,
      description: data.description,
      quantity: data.quantity,
      unitPrice: data.unitPrice,
      discountAmount: data.discountAmount,
      taxRate: data.taxRate,
      serviceDate: data.serviceDateISO ? new Date(data.serviceDateISO) : undefined,
      createdById: context.userId,
    })
    if (!charge) return actionError("That charge works out to zero — nothing to bill.", { code: "VALIDATION" })

    revalidateBilling({
      patientId: patient.id,
      encounterId: data.encounterId ?? null,
      admissionId: data.admissionId ?? null,
    })
    return actionOk({ id: charge.id }, "Charge added to the bill")
  }
)

/** Nightly bed charges for a stay, idempotent per night. */
export const accrueBedCharges = protectedAction<unknown, { created: number }>(
  "billing:create",
  async (context, input) => {
    const parsed = bedAccrualSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const admission = await prisma.admission.findFirst({
      where: { id: data.admissionId, organizationId: context.organizationId ?? "" },
      select: {
        id: true,
        admissionNo: true,
        patientId: true,
        organizationId: true,
        facilityId: true,
        status: true,
        admittedAt: true,
        dischargedAt: true,
        encounters: { select: { id: true }, orderBy: { startedAt: "asc" }, take: 1 },
        assignments: {
          orderBy: { startedAt: "asc" },
          select: {
            id: true,
            startedAt: true,
            endedAt: true,
            bed: {
              select: {
                code: true,
                dailyRate: true,
                ward: { select: { name: true } },
              },
            },
          },
        },
      },
    })
    if (!admission) return actionError("Admission not found.", { code: "NOT_FOUND" })
    if (admission.assignments.length === 0) {
      return actionError("This stay has no bed assignment to charge for.", { code: "CONFLICT" })
    }

    const through = data.throughISO
      ? new Date(data.throughISO)
      : (admission.dischargedAt ?? new Date())

    const created = await withTx(async (tx) => {
      let count = 0
      for (const assignment of admission.assignments) {
        count += await accrueBedNights(tx, {
          organizationId: admission.organizationId,
          facilityId: admission.facilityId,
          patientId: admission.patientId,
          admissionId: admission.id,
          encounterId: admission.encounters[0]?.id ?? null,
          createdById: context.userId,
          assignment: {
            id: assignment.id,
            startedAt: assignment.startedAt,
            endedAt: assignment.endedAt,
            bed: {
              code: assignment.bed.code,
              nightlyRate: toNumber(assignment.bed.dailyRate),
              ward: assignment.bed.ward,
            },
          },
          through,
        })
      }
      return count
    })

    revalidateBilling({ admissionId: admission.id, patientId: admission.patientId })
    return actionOk(
      { created },
      created === 0 ? "Every night is already charged" : `${created} night(s) charged`
    )
  }
)

// ─── Invoices ───────────────────────────────────────────────────────────────

/**
 * Builds an invoice from unbilled charges.
 *
 * Charges are re-read inside the transaction and their `netAmount` is recomputed
 * from quantity/price/tax, so a stale list on the client can only choose *which*
 * charges to bill — never what they cost.
 */
export const createInvoice = protectedAction<
  unknown,
  { id: string; invoiceNo: string; total: number; items: number }
>("billing:create", async (context, input) => {
  const parsed = invoiceSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data
  if (!context.organizationId || !context.facilityId) {
    return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
  }

  const patient = await prisma.patient.findUnique({
    where: { id: data.patientId },
    select: { id: true, facilityId: true, mrn: true },
  })
  if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })
  const facilityId = facilityFor(patient.facilityId, context.facilityId)
  if (!facilityId) {
    return actionError("This patient has no facility to bill against.", { code: "CONFLICT" })
  }

  const charges = await prisma.serviceCharge.findMany({
    where: {
      organizationId: context.organizationId,
      patientId: patient.id,
      status: "UNBILLED",
      ...(data.chargeIds.length > 0 ? { id: { in: data.chargeIds } } : {}),
      ...(data.admissionId ? { admissionId: data.admissionId } : {}),
      ...(data.encounterId ? { encounterId: data.encounterId } : {}),
    },
    orderBy: [{ serviceDate: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      sourceType: true,
      sourceId: true,
      description: true,
      quantity: true,
      unitPrice: true,
      discountAmount: true,
      taxRate: true,
      serviceDate: true,
      netAmount: true,
    },
  })
  if (charges.length === 0) {
    return actionError("There is nothing unbilled for this patient.", { code: "CONFLICT" })
  }

  const lines = charges.map((charge) => ({
    quantity: toNumber(charge.quantity),
    unitPrice: toNumber(charge.unitPrice),
    discountAmount: toNumber(charge.discountAmount),
    taxRate: toNumber(charge.taxRate),
  }))
  const totals = invoiceTotals(lines, { type: "NONE" })

  const result = await withTx(async (tx) => {
    const sequence = await consumeSequence(tx, "billing.invoice")
    const now = new Date()
    const invoice = await tx.invoice.create({
      data: {
        invoiceNo: sequence.formatted,
        organizationId: context.organizationId!,
        facilityId,
        patientId: patient.id,
        encounterId: data.encounterId ?? null,
        admissionId: data.admissionId ?? null,
        type: data.type,
        status: data.issue ? "ISSUED" : "DRAFT",
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        roundOff: totals.roundOff,
        totalAmount: totals.total,
        paidAmount: 0,
        insuranceAmount: 0,
        balanceAmount: totals.total,
        notes: data.notes ?? null,
        issuedAt: data.issue ? now : null,
        dueDate: new Date(now.getTime() + data.dueInDays * DAY_MS),
        createdById: context.userId,
      },
      select: { id: true, invoiceNo: true, totalAmount: true },
    })

    for (const [index, charge] of charges.entries()) {
      const line = lineTotals(lines[index])
      const item = await tx.invoiceItem.create({
        data: {
          invoiceId: invoice.id,
          sourceType: charge.sourceType,
          sourceId: charge.sourceId,
          description: charge.description,
          quantity: charge.quantity,
          unitPrice: charge.unitPrice,
          discountAmount: line.discountAmount,
          taxRate: charge.taxRate,
          taxAmount: line.taxAmount,
          lineTotal: line.lineTotal,
          serviceDate: charge.serviceDate,
        },
        select: { id: true },
      })
      // Claim the charge only if it is still unbilled — a charge can never sit
      // on two live invoices, whatever path raised them.
      const claimed = await tx.serviceCharge.updateMany({
        where: { id: charge.id, status: "UNBILLED" },
        data: { status: "INVOICED", invoiceItemId: item.id },
      })
      if (claimed.count !== 1) {
        throw new ConflictError(
          "Some of these charges were billed a moment ago on another invoice. Refresh and try again."
        )
      }
    }

    // Pharmacy dispenses carry their own charge flag so the pharmacy can see
    // which of its issues have reached a bill.
    const pharmacySources = charges
      .filter((charge) => charge.sourceType === "PHARMACY" && charge.sourceId)
      .map((charge) => charge.sourceId!)
    if (pharmacySources.length > 0) {
      const dispenses = await tx.dispenseItem.findMany({
        where: { id: { in: pharmacySources } },
        select: { dispenseId: true },
      })
      const dispenseIds = [...new Set(dispenses.map((row) => row.dispenseId))]
      if (dispenseIds.length > 0) {
        await tx.dispense.updateMany({
          where: { id: { in: dispenseIds } },
          data: { chargeStatus: "CHARGED" },
        })
      }
    }

    return invoice
  })

  revalidateBilling({
    invoiceId: result.id,
    patientId: patient.id,
    encounterId: data.encounterId ?? null,
    admissionId: data.admissionId ?? null,
  })
  return actionOk(
    {
      id: result.id,
      invoiceNo: result.invoiceNo,
      total: toNumber(result.totalAmount),
      items: charges.length,
    },
    `${result.invoiceNo} raised — ${charges.length} charge(s)`
  )
})

/** A manual line added straight to a draft or issued invoice. */
export const addInvoiceLine = protectedAction<unknown, { id: string; total: number }>(
  "billing:update",
  async (context, input) => {
    const parsed = invoiceLineSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const invoice = await prisma.invoice.findUnique({
      where: { id: data.invoiceId },
      select: {
        id: true,
        status: true,
        patientId: true,
        encounterId: true,
        admissionId: true,
        discountType: true,
        discountValue: true,
        items: {
          select: { quantity: true, unitPrice: true, discountAmount: true, taxRate: true },
        },
      },
    })
    if (!invoice) return actionError("Invoice not found.", { code: "NOT_FOUND" })
    if (invoice.status === "CANCELLED") {
      return actionError("This invoice was cancelled.", { code: "CONFLICT" })
    }

    const line = lineTotals({
      quantity: data.quantity,
      unitPrice: data.unitPrice,
      taxRate: data.taxRate,
    })

    const charges = invoice.items.map((item) => ({
      quantity: toNumber(item.quantity),
      unitPrice: toNumber(item.unitPrice),
      discountAmount: toNumber(item.discountAmount),
      taxRate: toNumber(item.taxRate),
    }))
    const totals = invoiceTotals(
      [...charges, { quantity: data.quantity, unitPrice: data.unitPrice, taxRate: data.taxRate }],
      { type: invoice.discountType, value: toNumber(invoice.discountValue) }
    )

    await prisma.$transaction([
      prisma.invoiceItem.create({
        data: {
          invoiceId: invoice.id,
          sourceType: "MANUAL",
          description: data.description,
          quantity: data.quantity,
          unitPrice: data.unitPrice,
          taxRate: data.taxRate,
          taxAmount: line.taxAmount,
          lineTotal: line.lineTotal,
        },
      }),
      prisma.invoice.update({
        where: { id: invoice.id },
        data: {
          subtotal: totals.subtotal,
          discountAmount: totals.discountAmount,
          taxAmount: totals.taxAmount,
          roundOff: totals.roundOff,
          totalAmount: totals.total,
          balanceAmount: round2(
            invoiceBalance({
              total: totals.total,
              paid: 0,
              insurance: 0,
            }).balance
          ),
        },
      }),
    ])

    // The balance has to account for money already received.
    await refreshInvoiceStatus(invoice.id)

    revalidateBilling({
      invoiceId: invoice.id,
      patientId: invoice.patientId,
      encounterId: invoice.encounterId,
      admissionId: invoice.admissionId,
    })
    return actionOk({ id: invoice.id, total: totals.total }, "Line added")
  }
)

/**
 * Recomputes paid/insurance/balance/status from the allocations.
 * Every action that touches money or lines ends by calling this, so the stored
 * totals can never drift from the rows that justify them.
 */
async function refreshInvoiceStatus(invoiceId: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      id: true,
      status: true,
      totalAmount: true,
      insuranceAmount: true,
      allocations: { select: { amount: true } },
      payments: { where: { status: "COMPLETED" }, select: { amount: true } },
    },
  })
  if (!invoice) return null

  const paid = round2(
    invoice.allocations.reduce((sum, allocation) => sum + toNumber(allocation.amount), 0)
  )
  const insurance = toNumber(invoice.insuranceAmount)
  const balance = invoiceBalance({
    total: toNumber(invoice.totalAmount),
    paid,
    insurance,
  })
  const status = invoiceStatusFrom(invoice.status as never, balance)

  const updated = await prisma.invoice.update({
    where: { id: invoice.id },
    data: {
      paidAmount: paid,
      balanceAmount: balance.balance,
      status,
      closedAt: status === "PAID" ? new Date() : null,
    },
    select: { id: true, status: true, balanceAmount: true, paidAmount: true },
  })
  return { ...updated, balance: toNumber(updated.balanceAmount), paid }
}

export const issueInvoice = protectedAction<unknown, { id: string; total: number }>(
  "billing:create",
  async (context, input) => {
    const parsed = invoiceIdSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const invoice = await prisma.invoice.findUnique({
      where: { id: parsed.data.invoiceId },
      select: {
        id: true,
        status: true,
        patientId: true,
        encounterId: true,
        admissionId: true,
        totalAmount: true,
        _count: { select: { items: true } },
      },
    })
    if (!invoice) return actionError("Invoice not found.", { code: "NOT_FOUND" })
    if (invoice.status !== "DRAFT") {
      return actionError("Only a draft invoice can be issued.", { code: "CONFLICT" })
    }
    if (invoice._count.items === 0) {
      return actionError("An invoice needs at least one line.", { code: "VALIDATION" })
    }

    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: "ISSUED", issuedAt: new Date(), balanceAmount: invoice.totalAmount },
    })
    revalidateBilling({
      invoiceId: invoice.id,
      patientId: invoice.patientId,
      encounterId: invoice.encounterId,
      admissionId: invoice.admissionId,
    })
    return actionOk({ id: invoice.id, total: toNumber(invoice.totalAmount) }, "Invoice issued")
  }
)

export const applyDiscount = protectedAction<
  unknown,
  { discountAmount: number; total: number; balance: number }
>("billing:discount", async (context, input) => {
  const parsed = discountSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const invoice = await prisma.invoice.findUnique({
    where: { id: data.invoiceId },
    select: {
      id: true,
      status: true,
      patientId: true,
      encounterId: true,
      admissionId: true,
      insuranceAmount: true,
      items: {
        select: { quantity: true, unitPrice: true, discountAmount: true, taxRate: true },
      },
    },
  })
  if (!invoice) return actionError("Invoice not found.", { code: "NOT_FOUND" })
  if (invoice.status === "CANCELLED") {
    return actionError("This invoice was cancelled.", { code: "CONFLICT" })
  }

  const lines = invoice.items.map((item) => ({
    quantity: toNumber(item.quantity),
    unitPrice: toNumber(item.unitPrice),
    discountAmount: toNumber(item.discountAmount),
    taxRate: toNumber(item.taxRate),
  }))
  const base = invoiceTotals(lines, { type: "NONE" })
  const discount = { type: data.type, value: data.value }
  const amount = invoiceDiscount(base.gross, discount)

  if (requiresDiscountApproval(base.gross, discount) && !context.can("billing:approve")) {
    return actionError(
      `A discount of ${amount.toFixed(2)} needs an approver (billing:approve).`,
      { code: "FORBIDDEN" }
    )
  }

  const totals = invoiceTotals(lines, discount)
  await prisma.invoice.update({
    where: { id: invoice.id },
    data: {
      discountType: data.type,
      discountValue: data.value,
      discountAmount: totals.discountAmount,
      discountReason: data.reason,
      discountApprovedById: context.userId,
      discountApprovedAt: new Date(),
      subtotal: totals.subtotal,
      taxAmount: totals.taxAmount,
      roundOff: totals.roundOff,
      totalAmount: totals.total,
    },
  })
  const refreshed = await refreshInvoiceStatus(invoice.id)

  revalidateBilling({
    invoiceId: invoice.id,
    patientId: invoice.patientId,
    encounterId: invoice.encounterId,
    admissionId: invoice.admissionId,
  })
  return actionOk(
    {
      discountAmount: totals.discountAmount,
      total: totals.total,
      balance: refreshed?.balance ?? totals.total,
    },
    `Discount of ${totals.discountAmount.toFixed(2)} applied`
  )
})

export const voidInvoice = protectedAction<unknown, { id: string }>(
  "billing:void",
  async (context, input) => {
    const parsed = voidInvoiceSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const invoice = await prisma.invoice.findUnique({
      where: { id: data.invoiceId },
      select: {
        id: true,
        status: true,
        patientId: true,
        encounterId: true,
        admissionId: true,
        payments: { where: { status: "COMPLETED" }, select: { id: true } },
      },
    })
    if (!invoice) return actionError("Invoice not found.", { code: "NOT_FOUND" })
    if (invoice.status === "CANCELLED") return actionError("Already cancelled.", { code: "CONFLICT" })
    if (invoice.payments.length > 0) {
      return actionError(
        "Money has been received against this invoice — refund it before voiding.",
        { code: "CONFLICT" }
      )
    }

    await withTx(async (tx) => {
      // Release the charges so they can be billed again on a fresh invoice.
      const items = await tx.invoiceItem.findMany({
        where: { invoiceId: invoice.id },
        select: { id: true },
      })
      const itemIds = items.map((item) => item.id)
      if (itemIds.length > 0) {
        await tx.serviceCharge.updateMany({
          where: { invoiceItemId: { in: itemIds } },
          data: { status: "UNBILLED", invoiceItemId: null },
        })
      }
      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          status: "CANCELLED",
          cancelledReason: data.reason,
          balanceAmount: 0,
          closedAt: new Date(),
        },
      })
    })

    revalidateBilling({
      invoiceId: invoice.id,
      patientId: invoice.patientId,
      encounterId: invoice.encounterId,
      admissionId: invoice.admissionId,
    })
    return actionOk({ id: invoice.id }, "Invoice cancelled — its charges are unbilled again")
  }
)

// ─── Payments ───────────────────────────────────────────────────────────────

export const recordPayment = protectedAction<
  unknown,
  { paymentNo: string; balance: number; status: string }
>("payment:record", async (context, input) => {
  const parsed = paymentSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data
  if (!context.organizationId || !context.facilityId) {
    return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
  }

  const invoice = await prisma.invoice.findUnique({
    where: { id: data.invoiceId },
    select: {
      id: true,
      invoiceNo: true,
      status: true,
      patientId: true,
      encounterId: true,
      admissionId: true,
      totalAmount: true,
      insuranceAmount: true,
      allocations: { select: { amount: true } },
    },
  })
  if (!invoice) return actionError("Invoice not found.", { code: "NOT_FOUND" })
  if (invoice.status === "CANCELLED") {
    return actionError("This invoice was cancelled.", { code: "CONFLICT" })
  }
  if (invoice.status === "DRAFT") {
    return actionError("Issue the invoice before taking payment.", { code: "CONFLICT" })
  }

  const paid = invoice.allocations.reduce((sum, row) => sum + toNumber(row.amount), 0)
  const balance = invoiceBalance({
    total: toNumber(invoice.totalAmount),
    paid,
    insurance: toNumber(invoice.insuranceAmount),
  })
  if (data.amount > balance.balance + 0.001) {
    return actionError(
      `That is more than the balance of ${balance.balance.toFixed(2)}. Take an advance instead.`,
      { code: "VALIDATION" }
    )
  }

  const result = await withTx(async (tx) => {
    // The receipt number is reserved first: that serialises payments, so the
    // balance re-check below sees every payment committed a moment ago. Two
    // cashiers settling the same bill can no longer both succeed.
    const sequence = await consumeSequence(tx, "billing.payment")
    const fresh = await tx.invoice.findUnique({
      where: { id: invoice.id },
      select: {
        status: true,
        totalAmount: true,
        insuranceAmount: true,
        allocations: { select: { amount: true } },
      },
    })
    if (!fresh || fresh.status === "CANCELLED") {
      throw new ConflictError("This invoice was cancelled a moment ago.")
    }
    const freshBalance = invoiceBalance({
      total: toNumber(fresh.totalAmount),
      paid: fresh.allocations.reduce((sum, row) => sum + toNumber(row.amount), 0),
      insurance: toNumber(fresh.insuranceAmount),
    })
    if (data.amount > freshBalance.balance + 0.001) {
      throw new ValidationError(
        freshBalance.balance <= 0.001
          ? "This invoice was settled a moment ago by another counter."
          : `Another payment just landed — the balance is now ${freshBalance.balance.toFixed(2)}.`
      )
    }
    const payment = await tx.payment.create({
      data: {
        paymentNo: sequence.formatted,
        organizationId: context.organizationId!,
        facilityId: context.facilityId!,
        patientId: invoice.patientId,
        invoiceId: invoice.id,
        amount: data.amount,
        method: data.method,
        status: "COMPLETED",
        reference: data.reference ?? null,
        notes: data.notes ?? null,
        receivedAt: data.receivedAtISO ? new Date(data.receivedAtISO) : new Date(),
        receivedById: context.userId,
      },
      select: { id: true, paymentNo: true },
    })
    await tx.paymentAllocation.create({
      data: { paymentId: payment.id, invoiceId: invoice.id, amount: data.amount },
    })
    return payment
  })

  const refreshed = await refreshInvoiceStatus(invoice.id)

  revalidateBilling({
    invoiceId: invoice.id,
    patientId: invoice.patientId,
    encounterId: invoice.encounterId,
    admissionId: invoice.admissionId,
  })
  return actionOk(
    {
      paymentNo: result.paymentNo,
      balance: refreshed?.balance ?? balance.balance,
      status: refreshed?.status ?? invoice.status,
    },
    `${result.paymentNo} recorded`
  )
})

/** Money taken before there is a bill — an advance or an admission deposit. */
export const recordAdvance = protectedAction<unknown, { id: string; paymentNo: string }>(
  "payment:record",
  async (context, input) => {
    const parsed = advanceSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const patient = await prisma.patient.findFirst({
      where: { id: data.patientId, organizationId: context.organizationId, deletedAt: null },
      select: { id: true, facilityId: true },
    })
    if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })
    const facilityId = facilityFor(patient.facilityId, context.facilityId)
    if (!facilityId) {
      return actionError("This patient has no facility to take money against.", {
        code: "CONFLICT",
      })
    }

    const sequence = await consumeSequence(prisma, "billing.payment")
    const payment = await prisma.payment.create({
      data: {
        paymentNo: sequence.formatted,
        organizationId: context.organizationId,
        facilityId,
        patientId: patient.id,
        amount: data.amount,
        method: data.method,
        status: "COMPLETED",
        reference: data.reference ?? null,
        notes: data.notes ?? null,
        receivedById: context.userId,
        isAdvance: true,
        unappliedAmount: data.amount,
      },
      select: { id: true, paymentNo: true },
    })

    revalidateBilling({ patientId: patient.id })
    return actionOk({ id: payment.id, paymentNo: payment.paymentNo }, "Advance received")
  }
)

export const applyAdvance = protectedAction<unknown, { applied: number; balance: number }>(
  "payment:record",
  async (context, input) => {
    const parsed = applyAdvanceSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const [payment, invoice] = await Promise.all([
      prisma.payment.findUnique({
        where: { id: data.paymentId },
        select: {
          id: true,
          patientId: true,
          status: true,
          amount: true,
          unappliedAmount: true,
          isAdvance: true,
        },
      }),
      prisma.invoice.findUnique({
        where: { id: data.invoiceId },
        select: {
          id: true,
          status: true,
          patientId: true,
          totalAmount: true,
          insuranceAmount: true,
          encounterId: true,
          admissionId: true,
          allocations: { select: { amount: true } },
        },
      }),
    ])
    if (!payment) return actionError("Payment not found.", { code: "NOT_FOUND" })
    if (!invoice) return actionError("Invoice not found.", { code: "NOT_FOUND" })
    if (payment.patientId !== invoice.patientId) {
      return actionError("That advance belongs to a different patient.", { code: "VALIDATION" })
    }
    if (payment.status !== "COMPLETED") {
      return actionError("That payment is no longer available.", { code: "CONFLICT" })
    }
    if (invoice.status === "CANCELLED" || invoice.status === "DRAFT") {
      return actionError("Only an issued invoice can receive an advance.", { code: "CONFLICT" })
    }

    const available = toNumber(payment.unappliedAmount)
    if (data.amount > available + 0.001) {
      return actionError(`Only ${available.toFixed(2)} of that advance is unapplied.`, {
        code: "VALIDATION",
      })
    }
    const paid = invoice.allocations.reduce((sum, row) => sum + toNumber(row.amount), 0)
    const balance = invoiceBalance({
      total: toNumber(invoice.totalAmount),
      paid,
      insurance: toNumber(invoice.insuranceAmount),
    })
    if (data.amount > balance.balance + 0.001) {
      return actionError(`That is more than the balance of ${balance.balance.toFixed(2)}.`, {
        code: "VALIDATION",
      })
    }

    await withTx(async (tx) => {
      await tx.paymentAllocation.create({
        data: { paymentId: payment.id, invoiceId: invoice.id, amount: data.amount },
      })
      await tx.payment.update({
        where: { id: payment.id },
        data: { unappliedAmount: round2(available - data.amount) },
      })
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { paidAmount: { increment: data.amount } },
      })
    })

    const refreshed = await refreshInvoiceStatus(invoice.id)
    revalidateBilling({
      invoiceId: invoice.id,
      patientId: invoice.patientId,
      encounterId: invoice.encounterId,
      admissionId: invoice.admissionId,
    })
    return actionOk(
      { applied: data.amount, balance: refreshed?.balance ?? balance.balance },
      "Advance applied"
    )
  }
)

// ─── Refunds ────────────────────────────────────────────────────────────────

export const requestRefund = protectedAction<unknown, { id: string; refundNo: string }>(
  "payment:refund",
  async (context, input) => {
    const parsed = refundSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    let patientId = data.patientId ?? null
    const paymentId = data.paymentId ?? null

    if (paymentId) {
      const payment = await prisma.payment.findUnique({
        where: { id: paymentId },
        select: { patientId: true, amount: true, status: true, refunds: { select: { amount: true, status: true } } },
      })
      if (!payment) return actionError("Payment not found.", { code: "NOT_FOUND" })
      if (payment.status !== "COMPLETED") {
        return actionError("That payment has already been refunded.", { code: "CONFLICT" })
      }
      const already = payment.refunds
        .filter((refund) => refund.status !== "REJECTED")
        .reduce((sum, refund) => sum + toNumber(refund.amount), 0)
      if (data.amount + already > toNumber(payment.amount) + 0.001) {
        return actionError(
          `That payment was ${toNumber(payment.amount).toFixed(2)} and ${already.toFixed(2)} is already refunded.`,
          { code: "VALIDATION" }
        )
      }
      patientId = payment.patientId
    }

    if (!patientId) return actionError("Pick a payment or a patient.", { code: "VALIDATION" })

    const sequence = await consumeSequence(prisma, "billing.refund")
    const refund = await prisma.refund.create({
      data: {
        refundNo: sequence.formatted,
        organizationId: context.organizationId,
        facilityId: context.facilityId,
        patientId,
        paymentId,
        invoiceId: data.invoiceId ?? null,
        amount: data.amount,
        reason: data.reason,
        method: data.method,
        status: "REQUESTED",
        requestedById: context.userId,
      },
      select: { id: true, refundNo: true },
    })

    revalidateBilling({ invoiceId: data.invoiceId ?? undefined, patientId })
    return actionOk(
      { id: refund.id, refundNo: refund.refundNo },
      `${refund.refundNo} raised — awaiting approval`
    )
  }
)

export const decideRefund = protectedAction<unknown, { id: string; status: string }>(
  "billing:approve",
  async (context, input) => {
    const parsed = refundDecisionSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const refund = await prisma.refund.findUnique({
      where: { id: data.refundId },
      select: {
        id: true,
        refundNo: true,
        status: true,
        amount: true,
        paymentId: true,
        invoiceId: true,
        patientId: true,
      },
    })
    if (!refund) return actionError("Refund not found.", { code: "NOT_FOUND" })
    if (refund.status === "PROCESSED" || refund.status === "REJECTED") {
      return actionError("This refund is already closed.", { code: "CONFLICT" })
    }
    if (data.decision === "PROCESSED" && refund.status !== "APPROVED") {
      return actionError("Approve the refund before paying it out.", { code: "CONFLICT" })
    }

    await withTx(async (tx) => {
      await tx.refund.update({
        where: { id: refund.id },
        data: {
          status: data.decision,
          notes: data.notes ?? null,
          approvedById: data.decision === "REJECTED" ? null : context.userId,
          approvedAt: data.decision === "REJECTED" ? null : new Date(),
          processedAt: data.decision === "PROCESSED" ? new Date() : null,
        },
      })

      if (data.decision === "PROCESSED" && refund.paymentId) {
        await tx.payment.update({
          where: { id: refund.paymentId },
          data: { status: "REFUNDED" },
        })
        // Reverse the allocation so the invoice reopens for the refunded amount.
        if (refund.invoiceId) {
          const allocation = await tx.paymentAllocation.findFirst({
            where: { paymentId: refund.paymentId, invoiceId: refund.invoiceId },
            select: { id: true, amount: true },
          })
          if (allocation) {
            const remaining = round2(toNumber(allocation.amount) - toNumber(refund.amount))
            if (remaining <= 0) {
              await tx.paymentAllocation.delete({ where: { id: allocation.id } })
            } else {
              await tx.paymentAllocation.update({
                where: { id: allocation.id },
                data: { amount: remaining },
              })
            }
          }
        }
      }
    })

    if (refund.invoiceId) await refreshInvoiceStatus(refund.invoiceId)

    revalidateBilling({ invoiceId: refund.invoiceId ?? undefined, patientId: refund.patientId })
    return actionOk(
      { id: refund.id, status: data.decision },
      `Refund ${data.decision.toLowerCase()}`
    )
  }
)

// ─── Insurance ──────────────────────────────────────────────────────────────

export const upsertPolicy = protectedAction<unknown, { id: string }>(
  "insurance:create",
  async (context, input) => {
    const parsed = policySchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId) {
      return actionError("Your account is not attached to an organisation.", {
        code: "FORBIDDEN",
      })
    }

    const existing = await prisma.insurancePolicy.findFirst({
      where: { organizationId: context.organizationId, policyNo: data.policyNo },
      select: { id: true },
    })

    const payload = {
      organizationId: context.organizationId,
      patientId: data.patientId,
      insurerName: data.insurerName,
      tpaName: data.tpaName ?? null,
      policyNo: data.policyNo,
      memberId: data.memberId ?? null,
      validFrom: new Date(data.validFromISO),
      validTo: new Date(data.validToISO),
      sumInsured: data.sumInsured,
      copayPercent: data.copayPercent,
      status: "ACTIVE" as const,
      notes: data.notes ?? null,
    }

    const policy = existing
      ? await prisma.insurancePolicy.update({
          where: { id: existing.id },
          data: payload,
          select: { id: true },
        })
      : await prisma.insurancePolicy.create({ data: payload, select: { id: true } })

    revalidatePath("/insurance")
    revalidatePath(`/patients/${data.patientId}`)
    return actionOk(policy, existing ? "Policy updated" : "Policy saved")
  }
)

export const createClaim = protectedAction<unknown, { id: string; claimNo: string }>(
  "insurance:create",
  async (context, input) => {
    const parsed = claimSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    let patientId = data.patientId ?? null
    let claimed = data.claimedAmount

    if (data.invoiceId) {
      const invoice = await prisma.invoice.findUnique({
        where: { id: data.invoiceId },
        select: {
          patientId: true,
          totalAmount: true,
          status: true,
          claims: { select: { claimedAmount: true, status: true } },
        },
      })
      if (!invoice) return actionError("Invoice not found.", { code: "NOT_FOUND" })
      if (invoice.status === "CANCELLED") {
        return actionError("That invoice was cancelled.", { code: "CONFLICT" })
      }
      const open = invoice.claims.filter((claim) => claim.status !== "REJECTED")
      if (open.length > 0) {
        return actionError("This invoice already has a live claim.", { code: "CONFLICT" })
      }
      const total = toNumber(invoice.totalAmount)
      if (claimed > total + 0.001) {
        return actionError(`A claim cannot exceed the invoice total of ${total.toFixed(2)}.`, {
          code: "VALIDATION",
        })
      }
      patientId = invoice.patientId
      if (data.claimedAmount === 0) claimed = total
    }

    if (!patientId) return actionError("Pick an invoice or a patient.", { code: "VALIDATION" })

    const sequence = await consumeSequence(prisma, "insurance.claim")
    const claim = await prisma.insuranceClaim.create({
      data: {
        claimNo: sequence.formatted,
        organizationId: context.organizationId,
        facilityId: context.facilityId,
        patientId,
        invoiceId: data.invoiceId ?? null,
        policyId: data.policyId ?? null,
        preAuthNo: data.preAuthNo ?? null,
        preAuthAmount: data.preAuthAmount,
        claimedAmount: round2(claimed),
        status: data.preAuthNo ? "PRE_AUTH_PENDING" : "DRAFT",
        notes: data.notes ?? null,
        createdById: context.userId,
      },
      select: { id: true, claimNo: true },
    })

    revalidateBilling({ invoiceId: data.invoiceId ?? undefined, claimId: claim.id, patientId })
    return actionOk(claim, `${claim.claimNo} created`)
  }
)

export const decideClaim = protectedAction<
  unknown,
  { id: string; status: string; outstanding: number }
>("insurance:approve", async (context, input) => {
  const parsed = claimDecisionSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const claim = await prisma.insuranceClaim.findUnique({
    where: { id: data.claimId },
    select: {
      id: true,
      claimNo: true,
      status: true,
      claimedAmount: true,
      approvedAmount: true,
      settledAmount: true,
      invoiceId: true,
      patientId: true,
      policy: { select: { copayPercent: true } },
    },
  })
  if (!claim) return actionError("Claim not found.", { code: "NOT_FOUND" })
  if (claim.status === "SETTLED") return actionError("This claim is settled.", { code: "CONFLICT" })

  const claimed = toNumber(claim.claimedAmount)
  const approvedInput = data.approvedAmount ?? toNumber(claim.approvedAmount)
  if (approvedInput > claimed + 0.001) {
    return actionError("An approval cannot exceed the claimed amount.", { code: "VALIDATION" })
  }

  // Copay is deducted from whatever the insurer approves unless the officer has
  // already keyed an approved amount — the officer's number always wins.
  const copay = claim.policy ? copaySplit(approvedInput, toNumber(claim.policy.copayPercent)) : null
  const approvedFinal =
    data.approvedAmount != null
      ? round2(data.approvedAmount)
      : data.status === "APPROVED" && copay
        ? copay.insurer
        : round2(approvedInput)

  const settled = data.settledAmount != null ? round2(data.settledAmount) : toNumber(claim.settledAmount)
  if (settled > approvedFinal + 0.001) {
    return actionError("A settlement cannot exceed the approved amount.", { code: "VALIDATION" })
  }

  const outstanding = claimOutstanding({
    claimedAmount: claimed,
    approvedAmount: approvedFinal,
    settledAmount: settled,
  }).outstanding

  await withTx(async (tx) => {
    await tx.insuranceClaim.update({
      where: { id: claim.id },
      data: {
        status: data.status,
        approvedAmount: approvedFinal,
        settledAmount: settled,
        tdsAmount: data.tdsAmount ?? 0,
        rejectionReason: data.rejectionReason ?? null,
        notes: data.notes ?? null,
        approvedById: ["APPROVED", "PARTIALLY_APPROVED", "SETTLED"].includes(data.status)
          ? context.userId
          : null,
        approvedAt: ["APPROVED", "PARTIALLY_APPROVED", "SETTLED"].includes(data.status)
          ? new Date()
          : null,
        submittedAt:
          ["SUBMITTED", "UNDER_REVIEW"].includes(data.status) && !claim.status.includes("SUBMITTED")
            ? new Date()
            : undefined,
        settledAt: data.status === "SETTLED" ? new Date() : null,
      },
    })

    // Once money is agreed, the invoice carries the insurer's share so the
    // patient's balance drops without a cash payment appearing in the till.
    if (claim.invoiceId && (approvedFinal > 0 || settled > 0)) {
      const invoice = await tx.invoice.findUnique({
        where: { id: claim.invoiceId },
        select: { totalAmount: true, allocations: { select: { amount: true } } },
      })
      if (invoice) {
        const paid = invoice.allocations.reduce((sum, row) => sum + toNumber(row.amount), 0)
        const covered = Math.min(round2(approvedFinal), toNumber(invoice.totalAmount))
        await tx.invoice.update({
          where: { id: claim.invoiceId },
          data: {
            insuranceAmount: covered,
            balanceAmount: invoiceBalance({
              total: toNumber(invoice.totalAmount),
              paid,
              insurance: covered,
            }).balance,
          },
        })
      }
    }
  })

  if (claim.invoiceId) await refreshInvoiceStatus(claim.invoiceId)

  revalidateBilling({ claimId: claim.id, invoiceId: claim.invoiceId ?? undefined, patientId: claim.patientId })
  return actionOk({ id: claim.id, status: data.status, outstanding }, `Claim ${data.status.toLowerCase()}`)
})

// ─── Packages ───────────────────────────────────────────────────────────────

export const upsertPackage = protectedAction<unknown, { id: string }>(
  "package:manage",
  async (context, input) => {
    const parsed = packageSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId) {
      return actionError("Your account is not attached to an organisation.", {
        code: "FORBIDDEN",
      })
    }

    const clash = await prisma.package.findFirst({
      where: {
        organizationId: context.organizationId,
        code: data.code,
        ...(data.id ? { id: { not: data.id } } : {}),
      },
      select: { id: true },
    })
    if (clash) return actionError("That package code is already in use.", { code: "CONFLICT" })

    const payload = {
      organizationId: context.organizationId,
      code: data.code,
      name: data.name,
      kind: data.kind,
      price: data.price,
      listPrice: data.listPrice,
      validityDays: data.validityDays,
      inclusions: data.inclusions ?? null,
      isActive: data.isActive,
    }
    const pkg = data.id
      ? await prisma.package.update({ where: { id: data.id }, data: payload, select: { id: true } })
      : await prisma.package.create({ data: payload, select: { id: true } })

    revalidatePath("/billing/packages")
    return actionOk(pkg, data.id ? "Package updated" : "Package created")
  }
)

export const enrollPackage = protectedAction<
  unknown,
  { id: string; chargeId: string | null; endsAt: Date }
>("billing:create", async (context, input) => {
  const parsed = enrollmentSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data
  if (!context.organizationId || !context.facilityId) {
    return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
  }

  const [patient, pkg] = await Promise.all([
    prisma.patient.findUnique({
      where: { id: data.patientId },
      select: { id: true, facilityId: true },
    }),
    prisma.package.findUnique({
      where: { id: data.packageId },
      select: {
        id: true,
        name: true,
        price: true,
        validityDays: true,
        isActive: true,
      },
    }),
  ])
  if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })
  if (!pkg) return actionError("Package not found.", { code: "NOT_FOUND" })
  if (!pkg.isActive) return actionError("That package has been retired.", { code: "CONFLICT" })
  const facilityId = facilityFor(patient.facilityId, context.facilityId)
  if (!facilityId) {
    return actionError("This patient has no facility to enrol against.", { code: "CONFLICT" })
  }

  const startsAt = data.startsAtISO ? new Date(data.startsAtISO) : new Date()
  const endsAt = new Date(startsAt.getTime() + pkg.validityDays * DAY_MS)

  const result = await withTx(async (tx) => {
    const enrollment = await tx.packageEnrollment.create({
      data: {
        organizationId: context.organizationId!,
        facilityId,
        patientId: patient.id,
        packageId: pkg.id,
        price: pkg.price,
        status: "ACTIVE",
        startsAt,
        endsAt,
        notes: data.notes ?? null,
        createdById: context.userId,
      },
      select: { id: true },
    })
    const charge = await createCharge(tx, {
      organizationId: context.organizationId!,
      facilityId,
      patientId: patient.id,
      sourceType: "PACKAGE",
      sourceId: enrollment.id,
      description: `Package — ${pkg.name}`,
      unitPrice: toNumber(pkg.price),
      serviceDate: startsAt,
      createdById: context.userId,
    })
    return { enrollment, chargeId: charge?.id ?? null }
  })

  revalidateBilling({ patientId: patient.id })
  revalidatePath("/billing/packages")
  return actionOk(
    { id: result.enrollment.id, chargeId: result.chargeId, endsAt },
    `Enrolled in ${pkg.name}`
  )
})

/** Small helper kept server-side so the invoice page can show the GST split. */
export async function invoiceTaxSplit(taxAmount: number) {
  return gstSplit(taxAmount)
}

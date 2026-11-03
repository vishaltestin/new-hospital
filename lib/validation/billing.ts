import { z } from "zod"

const cuid = z.string().min(20, "Pick a record").max(40)
const money = z.coerce.number().min(0).max(100_000_000)
const positiveMoney = z.coerce.number().gt(0, "Amount must be more than zero").max(100_000_000)
const text = (max: number) => z.string().trim().max(max)

export const CHARGE_SOURCE_TYPES = [
  "CONSULTATION",
  "BED",
  "LAB",
  "RADIOLOGY",
  "PHARMACY",
  "BLOOD",
  "PROCEDURE",
  "PACKAGE",
  "MANUAL",
  "OTHER",
] as const

export const CHARGE_SOURCE_LABELS: Record<
  (typeof CHARGE_SOURCE_TYPES)[number],
  string
> = {
  CONSULTATION: "Consultation",
  BED: "Bed / room",
  LAB: "Laboratory",
  RADIOLOGY: "Radiology",
  PHARMACY: "Pharmacy",
  BLOOD: "Blood bank",
  PROCEDURE: "Procedure",
  PACKAGE: "Package",
  MANUAL: "Manual",
  OTHER: "Other",
}

export const INVOICE_TYPES = [
  "OPD",
  "IPD",
  "PHARMACY",
  "DIAGNOSTIC",
  "PACKAGE",
  "MIXED",
  "ADVANCE",
] as const

export const PAYMENT_METHODS = [
  "CASH",
  "CARD",
  "UPI",
  "NETBANKING",
  "CHEQUE",
  "INSURANCE",
  "WAIVER",
] as const

export const PAYMENT_METHOD_LABELS: Record<
  (typeof PAYMENT_METHODS)[number],
  string
> = {
  CASH: "Cash",
  CARD: "Card",
  UPI: "UPI",
  NETBANKING: "Net banking",
  CHEQUE: "Cheque",
  INSURANCE: "Insurance",
  WAIVER: "Waiver",
}

export const DISCOUNT_TYPES = ["NONE", "AMOUNT", "PERCENT"] as const

export const CLAIM_STATUSES = [
  "DRAFT",
  "PRE_AUTH_PENDING",
  "PRE_AUTH_APPROVED",
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "PARTIALLY_APPROVED",
  "REJECTED",
  "SETTLED",
] as const

export const CLAIM_STATUS_LABELS: Record<
  (typeof CLAIM_STATUSES)[number],
  string
> = {
  DRAFT: "Draft",
  PRE_AUTH_PENDING: "Pre-auth pending",
  PRE_AUTH_APPROVED: "Pre-auth approved",
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  APPROVED: "Approved",
  PARTIALLY_APPROVED: "Partially approved",
  REJECTED: "Rejected",
  SETTLED: "Settled",
}

export const PACKAGE_KINDS = [
  "HEALTH_CHECK",
  "SURGICAL",
  "MATERNITY",
  "DAY_CARE",
  "OTHER",
] as const

export const PACKAGE_KIND_LABELS: Record<
  (typeof PACKAGE_KINDS)[number],
  string
> = {
  HEALTH_CHECK: "Health check",
  SURGICAL: "Surgical",
  MATERNITY: "Maternity",
  DAY_CARE: "Day care",
  OTHER: "Other",
}

// ─── Tariffs & charges ──────────────────────────────────────────────────────

export const tariffSchema = z.object({
  id: cuid.optional(),
  code: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, "Letters, digits, dash and underscore only"),
  name: z.string().trim().min(2).max(120),
  category: z.enum(CHARGE_SOURCE_TYPES).default("PROCEDURE"),
  price: money,
  gstRate: z.coerce.number().min(0).max(28).default(0),
  hsnCode: text(20).optional().nullable(),
  departmentId: cuid.optional().nullable(),
  isActive: z.boolean().default(true),
  notes: text(500).optional().nullable(),
})

export const manualChargeSchema = z.object({
  patientId: cuid,
  encounterId: cuid.optional().nullable(),
  admissionId: cuid.optional().nullable(),
  tariffId: cuid.optional().nullable(),
  sourceType: z.enum(CHARGE_SOURCE_TYPES).default("MANUAL"),
  description: z.string().trim().min(2).max(200),
  quantity: z.coerce.number().gt(0).max(1000).default(1),
  unitPrice: money,
  discountAmount: money.default(0),
  taxRate: z.coerce.number().min(0).max(28).default(0),
  serviceDateISO: z.string().optional(),
})

// ─── Invoices ───────────────────────────────────────────────────────────────

export const invoiceSchema = z.object({
  patientId: cuid,
  encounterId: cuid.optional().nullable(),
  admissionId: cuid.optional().nullable(),
  type: z.enum(INVOICE_TYPES).default("OPD"),
  /** Charges to pull in. Empty means "every unbilled charge for this patient". */
  chargeIds: z.array(cuid).max(500).default([]),
  notes: text(1000).optional().nullable(),
  dueInDays: z.coerce.number().int().min(0).max(180).default(0),
  issue: z.boolean().default(true),
})

export const invoiceLineSchema = z.object({
  invoiceId: cuid,
  description: z.string().trim().min(2).max(200),
  quantity: z.coerce.number().gt(0).max(1000).default(1),
  unitPrice: money,
  taxRate: z.coerce.number().min(0).max(28).default(0),
})

export const invoiceIdSchema = z.object({ invoiceId: cuid })

export const discountSchema = z.object({
  invoiceId: cuid,
  type: z.enum(DISCOUNT_TYPES),
  value: money.default(0),
  reason: z.string().trim().min(3, "Say why the discount is being given").max(300),
})

export const voidInvoiceSchema = z.object({
  invoiceId: cuid,
  reason: z.string().trim().min(5, "Give a reason").max(300),
})

// ─── Payments, advances, refunds ────────────────────────────────────────────

export const paymentSchema = z.object({
  invoiceId: cuid,
  amount: positiveMoney,
  method: z.enum(PAYMENT_METHODS).default("CASH"),
  reference: text(60).optional().nullable(),
  notes: text(500).optional().nullable(),
  receivedAtISO: z.string().optional(),
})

export const advanceSchema = z.object({
  patientId: cuid,
  amount: positiveMoney,
  method: z.enum(PAYMENT_METHODS).default("CASH"),
  reference: text(60).optional().nullable(),
  notes: text(500).optional().nullable(),
})

export const applyAdvanceSchema = z.object({
  paymentId: cuid,
  invoiceId: cuid,
  amount: positiveMoney,
})

export const refundSchema = z.object({
  paymentId: cuid.optional().nullable(),
  invoiceId: cuid.optional().nullable(),
  patientId: cuid.optional().nullable(),
  amount: positiveMoney,
  reason: z.string().trim().min(5, "Give a reason").max(500),
  method: z.enum(PAYMENT_METHODS).default("CASH"),
})

export const refundDecisionSchema = z.object({
  refundId: cuid,
  decision: z.enum(["APPROVED", "REJECTED", "PROCESSED"]),
  notes: text(300).optional().nullable(),
})

// ─── Insurance ──────────────────────────────────────────────────────────────

export const policySchema = z
  .object({
    patientId: cuid,
    insurerName: z.string().trim().min(2).max(120),
    tpaName: text(120).optional().nullable(),
    policyNo: z.string().trim().min(2).max(60),
    memberId: text(60).optional().nullable(),
    validFromISO: z.string().min(8),
    validToISO: z.string().min(8),
    sumInsured: money.default(0),
    copayPercent: z.coerce.number().min(0).max(100).default(0),
    notes: text(500).optional().nullable(),
  })
  .refine((data) => new Date(data.validToISO) >= new Date(data.validFromISO), {
    message: "The policy cannot end before it starts",
    path: ["validToISO"],
  })

export const claimSchema = z.object({
  invoiceId: cuid.optional().nullable(),
  patientId: cuid.optional().nullable(),
  policyId: cuid.optional().nullable(),
  preAuthNo: text(60).optional().nullable(),
  preAuthAmount: money.default(0),
  claimedAmount: positiveMoney,
  notes: text(1000).optional().nullable(),
})

export const claimDecisionSchema = z.object({
  claimId: cuid,
  status: z.enum([
    "PRE_AUTH_PENDING",
    "PRE_AUTH_APPROVED",
    "SUBMITTED",
    "UNDER_REVIEW",
    "APPROVED",
    "PARTIALLY_APPROVED",
    "REJECTED",
    "SETTLED",
  ]),
  approvedAmount: money.optional(),
  settledAmount: money.optional(),
  tdsAmount: money.optional(),
  rejectionReason: text(500).optional().nullable(),
  notes: text(500).optional().nullable(),
})

// ─── Packages ───────────────────────────────────────────────────────────────

export const packageSchema = z.object({
  id: cuid.optional(),
  code: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, "Letters, digits, dash and underscore only"),
  name: z.string().trim().min(2).max(120),
  kind: z.enum(PACKAGE_KINDS).default("HEALTH_CHECK"),
  price: money,
  listPrice: money.default(0),
  validityDays: z.coerce.number().int().min(1).max(365).default(30),
  inclusions: text(2000).optional().nullable(),
  isActive: z.boolean().default(true),
})

export const enrollmentSchema = z.object({
  patientId: cuid,
  packageId: cuid,
  startsAtISO: z.string().optional(),
  notes: text(500).optional().nullable(),
})

export const bedAccrualSchema = z.object({
  admissionId: cuid,
  /** Accrue every uncharged night up to and including this date. */
  throughISO: z.string().optional(),
})

/**
 * Money maths for the revenue cycle — pure, dependency-free, and the single
 * place where rounding is decided.
 *
 * Every amount in the database is `Decimal(12,2)`. JavaScript floats are fine
 * for arithmetic at this scale as long as the value is rounded back to paise at
 * each step, so these helpers do exactly that and never pass a raw float along.
 */

/** Round to paise, half up, avoiding the classic 1.005 → 1.00 float error. */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0
  const sign = value < 0 ? -1 : 1
  const scaled = Math.abs(value) * 100
  // `1e-9` absorbs the representation error before rounding.
  return (sign * Math.round(scaled + 1e-9)) / 100
}

/** Round to the nearest rupee — used for the "round off" line on an invoice. */
export function roundRupee(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round(value)
}

export function toNumber(value: number | string | { toString(): string }): number {
  return Number(String(value)) || 0
}

export function positive(value: number): number {
  return value > 0 ? value : 0
}

export interface ChargeLineInput {
  quantity: number
  unitPrice: number
  discountAmount?: number
  taxRate?: number
}

export interface ChargeLineTotals {
  /** quantity × unitPrice, before any discount. */
  gross: number
  discountAmount: number
  /** What the tax is computed on. */
  taxableAmount: number
  taxAmount: number
  lineTotal: number
}

/**
 * One line. A line discount can never exceed the line, and tax is charged on
 * the discounted amount — the same order the GST returns expect.
 */
export function lineTotals({
  quantity,
  unitPrice,
  discountAmount = 0,
  taxRate = 0,
}: ChargeLineInput): ChargeLineTotals {
  const gross = round2(positive(quantity) * positive(unitPrice))
  const discount = Math.min(round2(positive(discountAmount)), gross)
  const taxableAmount = round2(gross - discount)
  const taxAmount = round2((taxableAmount * positive(taxRate)) / 100)
  return {
    gross,
    discountAmount: discount,
    taxableAmount,
    taxAmount,
    lineTotal: round2(taxableAmount + taxAmount),
  }
}

export type InvoiceDiscountType = "NONE" | "AMOUNT" | "PERCENT"

export interface InvoiceTotals {
  subtotal: number
  lineDiscount: number
  discountAmount: number
  taxableAmount: number
  taxAmount: number
  gross: number
  roundOff: number
  total: number
}

/**
 * Invoice totals for a set of lines plus an invoice-level discount.
 *
 * The invoice discount is applied *after* tax, pro-rata in spirit but computed
 * as a single reduction of the gross total. Hospitals in India routinely bill a
 * "package" discount on the final figure and issue the credit note against it;
 * keeping it out of the tax base would silently overstate GST on every discount.
 */
export function invoiceTotals(
  lines: ChargeLineInput[],
  discount: { type: InvoiceDiscountType; value?: number } = { type: "NONE" }
): InvoiceTotals {
  const computed = lines.map((line) => lineTotals(line))
  const subtotal = round2(computed.reduce((sum, line) => sum + line.gross, 0))
  const lineDiscount = round2(computed.reduce((sum, line) => sum + line.discountAmount, 0))
  const taxAmount = round2(computed.reduce((sum, line) => sum + line.taxAmount, 0))
  const gross = round2(computed.reduce((sum, line) => sum + line.lineTotal, 0))

  const discountAmount = invoiceDiscount(gross, discount)
  const afterDiscount = round2(gross - discountAmount)
  const rounded = roundRupee(afterDiscount)

  return {
    subtotal,
    lineDiscount,
    discountAmount,
    taxableAmount: round2(subtotal - lineDiscount),
    taxAmount,
    gross,
    roundOff: round2(rounded - afterDiscount),
    total: round2(rounded),
  }
}

/** The discount value, resolved to an amount and capped at the bill. */
export function invoiceDiscount(
  gross: number,
  discount: { type: InvoiceDiscountType; value?: number }
): number {
  if (discount.type === "NONE") return 0
  const value = positive(discount.value ?? 0)
  const raw = discount.type === "PERCENT" ? (gross * Math.min(value, 100)) / 100 : value
  return Math.min(round2(raw), round2(gross))
}

/** Discounts above this value, or above this percentage, need approval. */
export const DISCOUNT_APPROVAL_AMOUNT = 1_000
export const DISCOUNT_APPROVAL_PERCENT = 10

export function requiresDiscountApproval(
  gross: number,
  discount: { type: InvoiceDiscountType; value?: number }
): boolean {
  if (discount.type === "NONE") return false
  const amount = invoiceDiscount(gross, discount)
  if (amount >= DISCOUNT_APPROVAL_AMOUNT) return true
  if (gross <= 0) return false
  return (amount / gross) * 100 > DISCOUNT_APPROVAL_PERCENT
}

/** CGST + SGST for an intra-state supply; the split is symmetrical. */
export function gstSplit(taxAmount: number): { cgst: number; sgst: number } {
  const half = round2(taxAmount / 2)
  return { cgst: half, sgst: round2(taxAmount - half) }
}

export interface InvoiceBalance {
  total: number
  paid: number
  insurance: number
  balance: number
  overpaid: number
}

/**
 * Balance = total − payments − insurance liability. Insurance is subtracted
 * because the insurer pays the hospital directly; it is still "collected", just
 * not at the counter, and it is settled by a claim rather than a payment.
 */
export function invoiceBalance(input: {
  total: number
  paid: number
  insurance?: number
}): InvoiceBalance {
  const total = round2(toNumber(input.total))
  const paid = round2(toNumber(input.paid))
  const insurance = round2(toNumber(input.insurance ?? 0))
  const covered = round2(paid + insurance)
  return {
    total,
    paid,
    insurance,
    balance: round2(positive(total - covered)),
    overpaid: round2(positive(covered - total)),
  }
}

export type InvoiceState =
  | "DRAFT"
  | "ISSUED"
  | "PARTIALLY_PAID"
  | "PAID"
  | "CANCELLED"

/**
 * The status an invoice *should* have given its money. The action layer derives
 * it from this rather than trusting whatever the last writer set, so a paid
 * invoice cannot drift back to "partial" after a data fix.
 */
export function invoiceStatusFrom(
  current: InvoiceState,
  balance: InvoiceBalance
): InvoiceState {
  if (current === "CANCELLED" || current === "DRAFT") return current
  if (balance.balance <= 0 && balance.total > 0) return "PAID"
  if (balance.paid > 0 || balance.insurance > 0) return "PARTIALLY_PAID"
  return "ISSUED"
}

export type AgeingBucket = "current" | "0-30" | "31-60" | "61-90" | "90+"

/** Receivables ageing, counted from the invoice due date. */
export function ageingBucket(dueDate: Date | null, now: Date): AgeingBucket {
  if (!dueDate) return "current"
  const days = Math.floor((now.getTime() - dueDate.getTime()) / 86_400_000)
  if (days <= 0) return "current"
  if (days <= 30) return "0-30"
  if (days <= 60) return "31-60"
  if (days <= 90) return "61-90"
  return "90+"
}

/** What the insurer still owes on a claim. */
export function claimOutstanding(claim: {
  claimedAmount: number
  approvedAmount: number
  settledAmount: number
}): { approved: number; settled: number; outstanding: number } {
  const approved = round2(toNumber(claim.approvedAmount))
  const settled = round2(toNumber(claim.settledAmount))
  return {
    approved,
    settled,
    outstanding: round2(positive(approved - settled)),
  }
}

/** Copay split for a policy: what the insurer bears and what the patient does. */
export function copaySplit(
  amount: number,
  copayPercent: number
): { insurer: number; patient: number } {
  const total = round2(toNumber(amount))
  const pct = Math.min(positive(toNumber(copayPercent)), 100)
  const patient = round2((total * pct) / 100)
  return { insurer: round2(total - patient), patient }
}

/**
 * Collection per method, for the day-close report. Kept here so the action layer
 * and any future export use exactly the same arithmetic.
 */
export function summariseCollections(
  payments: { amount: number; method: string }[]
): { method: string; amount: number }[] {
  const byMethod = new Map<string, number>()
  for (const payment of payments) {
    byMethod.set(
      payment.method,
      round2((byMethod.get(payment.method) ?? 0) + toNumber(payment.amount))
    )
  }
  return [...byMethod.entries()]
    .map(([method, amount]) => ({ method, amount }))
    .sort((a, b) => b.amount - a.amount)
}

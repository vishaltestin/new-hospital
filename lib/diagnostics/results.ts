/**
 * Pure result interpretation — no Prisma, no dates, no I/O, so it is unit-testable
 * and can be trusted inside a transaction.
 *
 * A numeric result is compared against the reference range (flag) and the critical
 * bounds (alert). Anything outside a critical bound is a critical alert; anything
 * outside the reference range but inside the critical bounds is a plain HIGH/LOW.
 * Text results (cultures, smears) are only flagged when the technologist marks them.
 */

export type LabFlag =
  "NORMAL" | "LOW" | "HIGH" | "CRITICAL_LOW" | "CRITICAL_HIGH" | "ABNORMAL"

export interface ResultBounds {
  refLow?: number | null
  refHigh?: number | null
  criticalLow?: number | null
  criticalHigh?: number | null
}

export interface FlagResult {
  flag: LabFlag
  isCritical: boolean
  /** Human-readable reason, shown in the critical-alert message. */
  message?: string
}

export function interpretNumericResult(
  value: number,
  bounds: ResultBounds
): FlagResult {
  const { refLow, refHigh, criticalLow, criticalHigh } = bounds

  if (criticalLow != null && value <= criticalLow) {
    return {
      flag: "CRITICAL_LOW",
      isCritical: true,
      message: `below the critical limit of ${criticalLow}`,
    }
  }
  if (criticalHigh != null && value >= criticalHigh) {
    return {
      flag: "CRITICAL_HIGH",
      isCritical: true,
      message: `above the critical limit of ${criticalHigh}`,
    }
  }
  if (refLow != null && value < refLow) {
    return { flag: "LOW", isCritical: false }
  }
  if (refHigh != null && value > refHigh) {
    return { flag: "HIGH", isCritical: false }
  }
  return { flag: "NORMAL", isCritical: false }
}

/**
 * Text results can never be range-checked, so the caller decides: a value that
 * starts with a recognised abnormal word is flagged ABNORMAL (not critical).
 */
const ABNORMAL_TEXT = /^(positive|reactive|detected|abnormal|growth|present)\b/i

export function interpretTextResult(value: string): FlagResult {
  const trimmed = value.trim()
  if (trimmed === "") return { flag: "NORMAL", isCritical: false }
  if (ABNORMAL_TEXT.test(trimmed)) {
    return { flag: "ABNORMAL", isCritical: false }
  }
  return { flag: "NORMAL", isCritical: false }
}

/** Formatting used by the chart, the worklist and the printed report. */
export function formatResultValue(item: {
  valueKind: "NUMERIC" | "TEXT"
  value?: number | null
  valueText?: string | null
  unit?: string | null
}): string {
  if (item.valueKind === "TEXT") return item.valueText?.trim() || "—"
  if (item.value == null) return "—"
  const number = Number(item.value)
  // Trim trailing zeros: 4.20 reads like a transcription error on a report.
  const rendered = String(Number(number.toFixed(2)))
  return item.unit ? `${rendered} ${item.unit}` : rendered
}

export function formatReference(item: {
  refLow?: number | null
  refHigh?: number | null
  refText?: string | null
}): string {
  if (item.refLow != null && item.refHigh != null)
    return `${item.refLow} – ${item.refHigh}`
  if (item.refLow != null) return `≥ ${item.refLow}`
  if (item.refHigh != null) return `≤ ${item.refHigh}`
  return item.refText?.trim() || "—"
}

/** Progress of an order, derived from its items — never stored twice. */
export function summariseLabOrder(items: { status: string }[]): {
  total: number
  verified: number
  resulted: number
  pending: number
  allVerified: boolean
  label: string
} {
  const active = items.filter((item) => item.status !== "CANCELLED")
  const total = active.length
  const verified = active.filter((item) => item.status === "VERIFIED").length
  const resulted = active.filter((item) => item.status === "RESULTED").length
  const pending = total - verified - resulted

  const label =
    total === 0
      ? "Nothing to do"
      : verified === total
        ? "Verified"
        : resulted > 0
          ? `${resulted} awaiting verification`
          : pending === total
            ? "Awaiting result"
            : `${total - pending}/${total} resulted`

  return {
    total,
    verified,
    resulted,
    pending,
    allVerified: total > 0 && verified === total,
    label,
  }
}

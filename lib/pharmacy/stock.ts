/**
 * Pure pharmacy rules — no Prisma, no clock, no I/O.
 *
 * Batch allocation is first-expiry-first-out (FEFO), the way a real pharmacy
 * works: the batch closest to expiry leaves the shelf first, so nothing dies on
 * it. Expired batches are never offered, and a request that cannot be filled in
 * full returns a shortfall rather than silently part-dispensing.
 */

export interface BatchCandidate {
  id: string
  batchNo: string
  expiryDate: Date
  quantity: number
  mrp: number | string | { toString(): string }
}

export interface Allocation {
  batchId: string
  batchNo: string
  quantity: number
  mrp: number
}

export interface AllocationPlan {
  allocations: Allocation[]
  allocated: number
  shortfall: number
  /** True when the plan fills the request exactly or better. */
  complete: boolean
}

const DAY_MS = 86_400_000

export function isExpired(expiryDate: Date, now: Date): boolean {
  // A batch is usable through the end of its expiry day.
  const endOfExpiry = new Date(expiryDate)
  endOfExpiry.setHours(23, 59, 59, 999)
  return endOfExpiry.getTime() < now.getTime()
}

/** Batches that may be dispensed, earliest expiry first. */
export function allocatableBatches(
  batches: BatchCandidate[],
  now: Date
): BatchCandidate[] {
  return batches
    .filter((batch) => batch.quantity > 0 && !isExpired(batch.expiryDate, now))
    .sort(
      (a, b) =>
        a.expiryDate.getTime() - b.expiryDate.getTime() ||
        a.batchNo.localeCompare(b.batchNo)
    )
}

export function planAllocation(
  batches: BatchCandidate[],
  requested: number,
  now: Date
): AllocationPlan {
  if (requested <= 0) {
    return { allocations: [], allocated: 0, shortfall: 0, complete: true }
  }

  const allocations: Allocation[] = []
  let remaining = requested

  for (const batch of allocatableBatches(batches, now)) {
    if (remaining === 0) break
    const take = Math.min(batch.quantity, remaining)
    allocations.push({
      batchId: batch.id,
      batchNo: batch.batchNo,
      quantity: take,
      mrp: Number(String(batch.mrp)),
    })
    remaining -= take
  }

  const allocated = requested - remaining
  return {
    allocations,
    allocated,
    shortfall: remaining,
    complete: remaining === 0,
  }
}

/** How far a prescription has been dispensed, derived from its lines. */
export function summarisePrescription(
  items: { quantity: number; dispensedQuantity: number }[]
): {
  totalLines: number
  filledLines: number
  totalUnits: number
  dispensedUnits: number
  complete: boolean
  label: string
} {
  const totalLines = items.length
  const filledLines = items.filter((item) => item.dispensedQuantity >= item.quantity).length
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0)
  const dispensedUnits = items.reduce(
    (sum, item) => sum + Math.min(item.dispensedQuantity, item.quantity),
    0
  )

  const label =
    totalLines === 0
      ? "Empty"
      : filledLines === totalLines
        ? "Dispensed in full"
        : dispensedUnits === 0
          ? "Awaiting dispensing"
          : `${filledLines}/${totalLines} lines dispensed`

  return {
    totalLines,
    filledLines,
    totalUnits,
    dispensedUnits,
    complete: totalLines > 0 && filledLines === totalLines,
    label,
  }
}

export type ExpiryBucket = "expired" | "critical" | "warning" | "ok"

/** 30 days for pharmacy, 7 days for blood — same idea, different thresholds. */
export function expiryBucket(expiryDate: Date, now: Date, warningDays = 90): ExpiryBucket {
  if (isExpired(expiryDate, now)) return "expired"
  const days = Math.floor((expiryDate.getTime() - now.getTime()) / DAY_MS)
  if (days <= 7) return "critical"
  if (days <= warningDays) return "warning"
  return "ok"
}

export function daysUntil(expiryDate: Date, now: Date): number {
  return Math.ceil((expiryDate.getTime() - now.getTime()) / DAY_MS)
}

/** Shelf value at purchase cost, used by the stock page and the reorder report. */
export function stockValue(
  batches: { quantity: number; purchaseRate: number | string | { toString(): string } }[]
): number {
  return batches.reduce(
    (sum, batch) => sum + batch.quantity * Number(String(batch.purchaseRate)),
    0
  )
}

/**
 * Blood: a unit may only be issued when it is available, unexpired and fully
 * screened negative. This is the rule the action layer enforces before writing
 * anything, so an infected or expired bag can never reach a patient.
 */
export function requireIssuableUnit(unit: {
  status: string
  expiresAt: Date
  hiv: string
  hbv: string
  hcv: string
  vdrl: string
  malaria: string
}, now: Date): { ok: true } | { ok: false; reason: string } {
  if (unit.status !== "AVAILABLE" && unit.status !== "RESERVED") {
    return { ok: false, reason: `Unit is ${unit.status.toLowerCase()}` }
  }
  if (isExpired(unit.expiresAt, now)) {
    return { ok: false, reason: "Unit has expired" }
  }
  const screens = [unit.hiv, unit.hbv, unit.hcv, unit.vdrl, unit.malaria]
  if (screens.some((screen) => screen === "POSITIVE")) {
    return { ok: false, reason: "Unit is seropositive and must be discarded" }
  }
  if (screens.some((screen) => screen === "PENDING")) {
    return { ok: false, reason: "Screening is incomplete" }
  }
  return { ok: true }
}

/** ABO compatibility for red cells (donor → recipient). */
const RBC_COMPATIBLE: Record<string, string[]> = {
  O_NEGATIVE: ["A_POSITIVE", "A_NEGATIVE", "B_POSITIVE", "B_NEGATIVE", "AB_POSITIVE", "AB_NEGATIVE", "O_POSITIVE", "O_NEGATIVE"],
  O_POSITIVE: ["A_POSITIVE", "B_POSITIVE", "AB_POSITIVE", "O_POSITIVE"],
  A_NEGATIVE: ["A_POSITIVE", "A_NEGATIVE", "AB_POSITIVE", "AB_NEGATIVE"],
  A_POSITIVE: ["A_POSITIVE", "AB_POSITIVE"],
  B_NEGATIVE: ["B_POSITIVE", "B_NEGATIVE", "AB_POSITIVE", "AB_NEGATIVE"],
  B_POSITIVE: ["B_POSITIVE", "AB_POSITIVE"],
  AB_NEGATIVE: ["AB_POSITIVE", "AB_NEGATIVE"],
  AB_POSITIVE: ["AB_POSITIVE"],
}

/**
 * For plasma products the rules invert (AB plasma is the universal donor), so
 * compatibility is only asserted for cellular components; FFP and cryo are
 * checked against the same-group or AB rule.
 */
export function isAboCompatible(
  donorGroup: string,
  recipientGroup: string,
  component: string
): boolean {
  if (component === "FFP" || component === "CRYOPRECIPITATE") {
    return donorGroup === "AB_POSITIVE" || donorGroup === "AB_NEGATIVE" || donorGroup === recipientGroup
  }
  return (RBC_COMPATIBLE[donorGroup] ?? []).includes(recipientGroup)
}

export function summariseBloodInventory(
  units: { bloodGroup: string; component: string; status: string; expiresAt: Date }[],
  now: Date
): { available: number; expiringSoon: number; expired: number; issued: number } {
  const available = units.filter(
    (unit) => unit.status === "AVAILABLE" && !isExpired(unit.expiresAt, now)
  )
  return {
    available: available.length,
    expiringSoon: available.filter((unit) => expiryBucket(unit.expiresAt, now, 7) === "critical")
      .length,
    expired: units.filter((unit) => isExpired(unit.expiresAt, now)).length,
    issued: units.filter((unit) => unit.status === "ISSUED" || unit.status === "TRANSFUSED")
      .length,
  }
}

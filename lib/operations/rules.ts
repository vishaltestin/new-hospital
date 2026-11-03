/**
 * Operations rules — stores, procurement, housekeeping, maintenance, fleet.
 *
 * Every number a screen shows is computed here, so the pages, the actions and
 * `test:operations` cannot disagree: purchase-order totals, the three-way match
 * against the vendor bill, stock valuation and replenishment, cleaning SLAs,
 * maintenance down-time and preventive-service due dates, and fleet status.
 */

export type Money = number | string | { toString(): string }

export function num(value: Money | null | undefined): number {
  if (value === null || value === undefined) return 0
  const parsed = typeof value === "number" ? value : Number(value.toString())
  return Number.isFinite(parsed) ? parsed : 0
}

export const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

// ─── Procurement ─────────────────────────────────────────────────────────────

export interface OrderLineInput {
  quantity: number
  unitPrice: Money
  taxRate: Money
}

export interface LineTotals {
  quantity: number
  gross: number
  taxAmount: number
  lineTotal: number
}

/** One purchase-order line: quantity × price, then GST on top. */
export function orderLineTotals(line: OrderLineInput): LineTotals {
  const quantity = Math.max(0, Math.round(line.quantity))
  const gross = round2(quantity * num(line.unitPrice))
  const taxAmount = round2((gross * num(line.taxRate)) / 100)
  return { quantity, gross, taxAmount, lineTotal: round2(gross + taxAmount) }
}

export interface OrderTotals {
  subtotal: number
  taxAmount: number
  freight: number
  total: number
  quantity: number
}

/** The whole order, with freight added after tax. */
export function purchaseOrderTotals(
  lines: OrderLineInput[],
  freight: Money = 0
): OrderTotals {
  const perLine = lines.map(orderLineTotals)
  const subtotal = round2(perLine.reduce((sum, line) => sum + line.gross, 0))
  const taxAmount = round2(perLine.reduce((sum, line) => sum + line.taxAmount, 0))
  const freightAmount = round2(num(freight))
  return {
    subtotal,
    taxAmount,
    freight: freightAmount,
    total: round2(subtotal + taxAmount + freightAmount),
    quantity: perLine.reduce((sum, line) => sum + line.quantity, 0),
  }
}

export const MATCH_TOLERANCE = 1 // rupees

export interface MatchInput {
  ordered: { itemId: string; quantity: number; unitPrice: Money; taxRate?: Money }[]
  received: { itemId: string; quantity: number; unitPrice: Money; taxRate?: Money }[]
  invoiceAmount: Money
  freight?: Money
}

export interface MatchResult {
  orderedValue: number
  receivedValue: number
  invoiceAmount: number
  /** Positive means the vendor billed more than we accepted. */
  variance: number
  withinTolerance: boolean
  shortLines: { itemId: string; ordered: number; received: number }[]
}

/** What a set of lines is worth once GST is on them. */
function taxedValue(lines: { quantity: number; unitPrice: Money; taxRate?: Money }[]): number {
  return round2(
    lines.reduce(
      (sum, line) =>
        sum + orderLineTotals({ quantity: line.quantity, unitPrice: line.unitPrice, taxRate: line.taxRate ?? 0 }).lineTotal,
      0
    )
  )
}

/**
 * Three-way match: what was ordered, what was received and what the vendor
 * billed. A GRN can post with a short delivery; it cannot post a bill that does
 * not agree with the goods it accepted. Both sides are compared with GST, which
 * is how a vendor invoice is written, and freight is added on top.
 */
export function threeWayMatch(input: MatchInput): MatchResult {
  const orderedValue = taxedValue(input.ordered)
  const receivedValue = taxedValue(input.received)
  const invoiceAmount = round2(num(input.invoiceAmount))
  const variance = round2(invoiceAmount - (receivedValue + round2(num(input.freight))))

  const shortLines = input.ordered
    .map((line) => {
      const received = input.received
        .filter((row) => row.itemId === line.itemId)
        .reduce((sum, row) => sum + row.quantity, 0)
      return { itemId: line.itemId, ordered: line.quantity, received }
    })
    .filter((row) => row.received < row.ordered)

  return {
    orderedValue,
    receivedValue,
    invoiceAmount,
    variance,
    withinTolerance: Math.abs(variance) <= MATCH_TOLERANCE,
    shortLines,
  }
}

// ─── Stores ──────────────────────────────────────────────────────────────────

export interface StockRow {
  quantity: number
  unitCost: Money
}

/** Value of what is on the shelf, at last agreed cost. */
export function stockValuation(rows: StockRow[]): number {
  return round2(rows.reduce((sum, row) => sum + row.quantity * num(row.unitCost), 0))
}

export interface ReorderInput {
  itemId: string
  name: string
  unit: string
  packSize: number
  reorderLevel: number
  onHand: number
}

export interface ReorderSuggestion {
  itemId: string
  name: string
  unit: string
  onHand: number
  reorderLevel: number
  /** Rounded up to whole packs, because that is how it is bought. */
  suggestedQty: number
  belowLevel: boolean
}

/**
 * Replenishment: anything at or under its reorder level is suggested back to
 * twice the level (a working buffer), rounded up to full packs.
 */
export function reorderSuggestions(items: ReorderInput[]): ReorderSuggestion[] {
  return items
    .filter((item) => item.onHand <= item.reorderLevel)
    .map((item) => {
      const pack = Math.max(1, Math.round(item.packSize) || 1)
      const target = Math.max(item.reorderLevel * 2 - item.onHand, pack)
      const suggestedQty = Math.ceil(target / pack) * pack
      return {
        itemId: item.itemId,
        name: item.name,
        unit: item.unit,
        onHand: item.onHand,
        reorderLevel: item.reorderLevel,
        suggestedQty,
        belowLevel: true,
      }
    })
    .sort((a, b) => a.onHand - b.onHand || a.name.localeCompare(b.name))
}

/** What the balance becomes after a movement; refuses to go negative. */
export function balanceAfter(current: number, type: string, quantity: number): number {
  const qty = Math.abs(Math.round(quantity))
  const before = Math.round(current)
  switch (type) {
    case "RECEIPT":
    case "RETURN":
      return before + qty
    case "ISSUE":
    case "WASTAGE":
      return Math.max(0, before - qty)
    case "TRANSFER":
      return Math.max(0, before - qty)
    case "ADJUSTMENT":
      return Math.max(0, Math.round(quantity))
    default:
      return before
  }
}

// ─── Housekeeping ────────────────────────────────────────────────────────────

/** Minutes a job of each kind should take, from the request. */
export const HOUSEKEEPING_SLA_MINUTES: Record<string, number> = {
  DISCHARGE_CLEAN: 45,
  TERMINAL_CLEAN: 120,
  DAILY_CLEAN: 30,
  DEEP_CLEAN: 180,
  LINEN_CHANGE: 20,
  SPILL: 15,
  PEST_CONTROL: 240,
}

export const PRIORITY_RANK: Record<string, number> = {
  URGENT: 1,
  HIGH: 2,
  NORMAL: 3,
  LOW: 4,
}

export function housekeepingDue(type: string, requestedAt: Date): Date {
  const minutes = HOUSEKEEPING_SLA_MINUTES[type] ?? 60
  return new Date(requestedAt.getTime() + minutes * 60_000)
}

/** A job past its due time (or left open far too long) is a breach. */
export function isHousekeepingOverdue(
  task: { status: string; dueAt: Date | null; requestedAt: Date },
  now: Date = new Date()
): boolean {
  if (task.status === "DONE" || task.status === "VERIFIED" || task.status === "CANCELLED") {
    return false
  }
  const due = task.dueAt ?? housekeepingDue("DAILY_CLEAN", task.requestedAt)
  return now.getTime() > due.getTime()
}

export function housekeepingMinutes(
  task: { startedAt: Date | null; completedAt: Date | null }
): number | null {
  if (!task.startedAt || !task.completedAt) return null
  return Math.max(
    0,
    Math.round((task.completedAt.getTime() - task.startedAt.getTime()) / 60_000)
  )
}

// ─── Maintenance ─────────────────────────────────────────────────────────────

export function downtimeMinutes(request: {
  startedAt: Date | null
  resolvedAt: Date | null
}): number | null {
  if (!request.startedAt || !request.resolvedAt) return null
  return Math.max(
    0,
    Math.round((request.resolvedAt.getTime() - request.startedAt.getTime()) / 60_000)
  )
}

/** Preventive visits fall due from the last service plus the interval. */
export function nextServiceDate(
  lastServicedAt: Date | null,
  intervalMonths: number | null
): Date | null {
  if (!lastServicedAt || !intervalMonths || intervalMonths <= 0) return null
  const due = new Date(lastServicedAt)
  due.setMonth(due.getMonth() + intervalMonths)
  return due
}

export function isServiceDue(
  asset: { nextServiceDue: Date | null; status: string },
  now: Date = new Date(),
  withinDays = 0
): boolean {
  if (!asset.nextServiceDue || asset.status === "RETIRED") return false
  const horizon = now.getTime() + withinDays * 86_400_000
  return asset.nextServiceDue.getTime() <= horizon
}

/** Open work in priority order — the technician's queue. */
export function sortWorkQueue<T extends { priority: string; createdAt: Date }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const rank = (PRIORITY_RANK[a.priority] ?? 5) - (PRIORITY_RANK[b.priority] ?? 5)
    if (rank !== 0) return rank
    return a.createdAt.getTime() - b.createdAt.getTime()
  })
}

// ─── Ambulance ───────────────────────────────────────────────────────────────

/** Trips that tie a vehicle up; an idle fleet is what the dispatcher can send. */
export const ACTIVE_TRIP_STATUSES = ["REQUESTED", "DISPATCHED", "AT_SCENE"] as const

export function fleetAvailability(
  fleet: { id: string; status: string }[],
  activeTrips: { ambulanceId: string; status: string }[]
) {
  const busy = new Set(
    activeTrips
      .filter((trip) => (ACTIVE_TRIP_STATUSES as readonly string[]).includes(trip.status))
      .map((trip) => trip.ambulanceId)
  )
  const available = fleet.filter((vehicle) => vehicle.status === "AVAILABLE" && !busy.has(vehicle.id))
  return {
    total: fleet.length,
    available: available.length,
    onTrip: fleet.filter((vehicle) => vehicle.status === "ON_TRIP" || busy.has(vehicle.id)).length,
    offRoad: fleet.filter(
      (vehicle) => vehicle.status === "MAINTENANCE" || vehicle.status === "OFF_ROAD"
    ).length,
    availableIds: available.map((vehicle) => vehicle.id),
  }
}

export function tripMinutes(trip: {
  dispatchedAt: Date | null
  completedAt: Date | null
}): number | null {
  if (!trip.dispatchedAt || !trip.completedAt) return null
  return Math.max(
    0,
    Math.round((trip.completedAt.getTime() - trip.dispatchedAt.getTime()) / 60_000)
  )
}

/** Distance covered on the run, from the odometer reading. */
export function tripDistanceKm(trip: {
  odometerStart: number | null
  odometerEnd: number | null
}): number | null {
  if (trip.odometerStart === null || trip.odometerEnd === null) return null
  return Math.max(0, trip.odometerEnd - trip.odometerStart)
}

/** Tariff code for a trip: the vehicle class decides the price list entry. */
export function ambulanceTariffCode(type: string): string {
  switch (type) {
    case "ALS":
      return "SERV-AMB-ALS"
    case "CARDIAC":
      return "SERV-AMB-CARDIAC"
    case "NEONATAL":
      return "SERV-AMB-NEONATAL"
    case "MORTUARY":
      return "SERV-AMB-MORTUARY"
    default:
      return "SERV-AMB-BLS"
  }
}

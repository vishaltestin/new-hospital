/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Analytics rules — bucketing, ratios, turnaround times and CSV rendering.
 *
 * Pure by design: the queries hand in numbers, these functions decide what the
 * dashboard and the downloadable report both say. A figure that appears on a
 * chart and the same figure in an export are produced by the same function, so
 * they cannot disagree.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export type Money = number

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

/** Percentage of a whole, to one decimal, safe at zero. */
export function percentage(part: number, whole: number): number {
  if (!whole) return 0
  return Math.round((part / whole) * 1000) / 10
}

/** Signed change against a previous period; null when there is no baseline. */
export function growthPercent(current: number, previous: number): number | null {
  if (!previous) return current > 0 ? 100 : null
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10
}

export function occupancyRate(occupied: number, total: number): number {
  return percentage(occupied, total)
}

/** Minutes between two instants, floored at zero; null when either is missing. */
export function minutesBetween(start: Date | null, end: Date | null): number | null {
  if (!start || !end) return null
  const diff = Math.floor((end.getTime() - start.getTime()) / 60_000)
  return diff < 0 ? null : diff
}

export function average(values: readonly (number | null)[]): number | null {
  const usable = values.filter((value): value is number => value !== null && Number.isFinite(value))
  if (usable.length === 0) return null
  return Math.round(sum(usable) / usable.length)
}

/** The 90th percentile — the number a turnaround promise is usually made on. */
export function percentile90(values: readonly (number | null)[]): number | null {
  const usable = values
    .filter((value): value is number => value !== null && Number.isFinite(value))
    .sort((a, b) => a - b)
  if (usable.length === 0) return null
  const index = Math.min(usable.length - 1, Math.ceil(usable.length * 0.9) - 1)
  return usable[index]
}

export interface MonthBucket {
  key: string
  label: string
  start: Date
  end: Date
}

/** The last `count` months ending with the month of `reference`. */
export function monthBuckets(reference: Date, count: number): MonthBucket[] {
  const buckets: MonthBucket[] = []
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const start = new Date(
      Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth() - offset, 1)
    )
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1))
    buckets.push({
      key: `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}`,
      label: start.toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }),
      start,
      end,
    })
  }
  return buckets
}

/**
 * Fills a monthly series from dated rows. Missing months are zero rather than
 * absent, because a gap in a revenue line is a fact worth seeing.
 */
export function bucketSeries<T extends { at: Date }>(
  rows: readonly T[],
  buckets: readonly MonthBucket[],
  value: (row: T) => number
): { key: string; label: string; value: number }[] {
  return buckets.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    value: round2(
      sum(
        rows
          .filter((row) => row.at >= bucket.start && row.at < bucket.end)
          .map((row) => value(row))
      )
    ),
  }))
}

/** The biggest `n` rows by value, for a horizontal bar chart. */
export function topN<T>(rows: readonly T[], value: (row: T) => number, n: number): T[] {
  return [...rows].sort((a, b) => value(b) - value(a)).slice(0, n)
}

/** Share-of-total rows, ready for a pie or a stacked bar. */
export function withShare<T>(
  rows: readonly T[],
  value: (row: T) => number
): (T & { share: number })[] {
  const total = sum(rows.map(value))
  return rows.map((row) => ({ ...row, share: percentage(value(row), total) }))
}

/** Average revenue per patient, the number finance asks for first. */
export function revenuePerPatient(revenue: number, patients: number): number {
  if (patients <= 0) return 0
  return round2(revenue / patients)
}

// ─── CSV ────────────────────────────────────────────────────────────────────

/**
 * Escapes one CSV cell. A leading `=`, `+`, `-` or `@` is prefixed with a quote
 * so a spreadsheet treats it as text, not a formula — patient names and notes
 * reach these exports.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ""
  let text =
    value instanceof Date
      ? value.toISOString().slice(0, 10)
      : typeof value === "number"
        ? String(round2(value))
        : String(value)
  // A number that happens to be negative is not an injection; "-5" must reach
  // the spreadsheet as an amount. A string starting "-" that is not a number is
  // how a formula sneaks in, and that one gets defused.
  const risky = typeof value === "number" ? false : /^[=+@]/.test(text) || /^-(?!\d)/.test(text)
  if (risky) text = `'${text}`
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`
  return text
}

export interface CsvColumn<Row> {
  header: string
  value: (row: Row) => unknown
}

/** Renders a full CSV document (header row included) with CRLF line endings. */
export function toCsv<Row>(columns: readonly CsvColumn<Row>[], rows: readonly Row[]): string {
  const header = columns.map((column) => csvCell(column.header)).join(",")
  const body = rows.map((row) => columns.map((column) => csvCell(column.value(row))).join(","))
  return [header, ...body].join("\r\n") + "\r\n"
}

/** A file name that survives every browser and spreadsheet. */
export function csvFileName(key: string, fromISO?: string, toISO?: string): string {
  const suffix = fromISO && toISO ? `-${fromISO}_${toISO}` : `-${new Date().toISOString().slice(0, 10)}`
  return `${key.replace(/[^a-z0-9-]/gi, "-").toLowerCase()}${suffix}.csv`
}

// ─── Date ranges ────────────────────────────────────────────────────────────

export interface DateRange {
  from: Date
  to: Date
  fromISO: string
  toISO: string
}

/** Longest period a report or export may cover in one request. */
export const MAX_RANGE_DAYS = 366

/** Defaults to the last 30 days when the caller supplies nothing usable. */
export function resolveRange(
  fromISO: string | undefined,
  toISO: string | undefined,
  now = new Date()
): DateRange {
  const iso = (date: Date) => date.toISOString().slice(0, 10)
  // Shape *and* calendar: "2026-13-99" matches the regex but is not a date.
  const valid = (value?: string) =>
    Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value)) &&
    !Number.isNaN(new Date(`${value}T00:00:00.000Z`).getTime())
  let to = valid(toISO) ? toISO! : iso(now)
  let from = valid(fromISO)
    ? fromISO!
    : iso(new Date(new Date(`${to}T00:00:00.000Z`).getTime() - 29 * 86_400_000))
  // A reversed range is a typo, not an empty report.
  if (from > to) [from, to] = [to, from]
  // Cap at one year so a single request can never scan the whole history.
  const earliest = iso(new Date(new Date(`${to}T00:00:00.000Z`).getTime() - (MAX_RANGE_DAYS - 1) * 86_400_000))
  if (from < earliest) from = earliest
  return {
    from: new Date(`${from}T00:00:00.000Z`),
    to: new Date(`${to}T23:59:59.999Z`),
    fromISO: from,
    toISO: to,
  }
}

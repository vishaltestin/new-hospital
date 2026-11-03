/**
 * Timezone helpers.
 *
 * The database stores UTC instants, but hospitals think in wall-clock clinic
 * times ("09:30 on Tuesday"). Everything that crosses that boundary goes through
 * this module so there is exactly one conversion implementation in the app.
 *
 * Clinic templates therefore store *minutes from midnight* rather than a
 * timestamp — immune to DST arithmetic and unambiguous to display.
 */

const MS_PER_MINUTE = 60_000

/** Offset of `timeZone` from UTC, in milliseconds, at the given instant. */
function offsetMs(instant: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })

  const parts = formatter.formatToParts(instant)
  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0)

  const asUtc = Date.UTC(
    lookup("year"),
    lookup("month") - 1,
    lookup("day"),
    lookup("hour") % 24,
    lookup("minute"),
    lookup("second")
  )

  return asUtc - instant.getTime()
}

/** Converts "2026-11-02" + minutes-from-midnight in `timeZone` into a UTC instant. */
export function zonedMinutesToUtc(
  dateISO: string,
  minutes: number,
  timeZone: string
): Date {
  const [year, month, day] = dateISO.split("-").map(Number)
  const naive = Date.UTC(
    year,
    month - 1,
    day,
    Math.floor(minutes / 60),
    minutes % 60
  )

  // Two passes settle DST edges without a timezone dependency.
  const firstGuess = naive - offsetMs(new Date(naive), timeZone)
  const refined = naive - offsetMs(new Date(firstGuess), timeZone)

  return new Date(refined)
}

/** The inverse: a UTC instant rendered as a date + minutes in `timeZone`. */
export function utcToZonedParts(
  instant: Date,
  timeZone: string
): { dateISO: string; minutes: number; weekday: number } {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })

  const parts = formatter.formatToParts(instant)
  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0)

  const dateISO = `${lookup("year")}-${String(lookup("month")).padStart(2, "0")}-${String(
    lookup("day")
  ).padStart(2, "0")}`
  const minutes = (lookup("hour") % 24) * 60 + lookup("minute")

  return { dateISO, minutes, weekday: weekdayOf(dateISO) }
}

/** "2026-11-02" → UTC midnight Date, used for date-only columns and queries. */
export function dateOnlyUtc(dateISO: string): Date {
  return new Date(`${dateISO}T00:00:00.000Z`)
}

/** UTC Date (any time) → "2026-11-02" from its UTC components. */
export function isoFromDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** Today's date in the organisation timezone. */
export function todayISO(timeZone = "Asia/Kolkata"): string {
  return utcToZonedParts(new Date(), timeZone).dateISO
}

/** Current wall-clock minutes in the organisation timezone. */
export function nowMinutes(timeZone = "Asia/Kolkata"): number {
  return utcToZonedParts(new Date(), timeZone).minutes
}

/** 0 = Sunday … 6 = Saturday, computed from the date string (no tz drift). */
export function weekdayOf(dateISO: string): number {
  const [year, month, day] = dateISO.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

export function addDaysISO(dateISO: string, days: number): string {
  const [year, month, day] = dateISO.split("-").map(Number)
  const shifted = new Date(Date.UTC(year, month - 1, day + days))
  return shifted.toISOString().slice(0, 10)
}

/**
 * Adds calendar months, clamping to the last valid day of the target month so a
 * monthly series that starts on the 31st never silently rolls into the next month.
 */
export function addMonthsISO(dateISO: string, months: number): string {
  const [year, month, day] = dateISO.split("-").map(Number)
  const target = new Date(Date.UTC(year, month - 1 + months, 1))
  const daysInTargetMonth = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
  ).getUTCDate()
  target.setUTCDate(Math.min(day, daysInTargetMonth))
  return target.toISOString().slice(0, 10)
}

export function isValidDateISO(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

/** 570 → "09:30" */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60) % 24
  const mins = minutes % 60
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`
}

/** "09:30" → 570 */
export function parseTimeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number)
  return hours * 60 + (minutes || 0)
}

/** 570 → "9:30 AM" */
export function formatMinutesLabel(minutes: number, locale = "en-IN"): string {
  const date = new Date(
    Date.UTC(2000, 0, 1, Math.floor(minutes / 60), minutes % 60)
  )
  return new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "UTC",
  }).format(date)
}

/** Length in minutes between two instants. */
export function minutesBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / MS_PER_MINUTE)
}

export function formatDateISO(dateISO: string, locale = "en-IN"): string {
  const date = dateOnlyUtc(dateISO)
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date)
}

export const WEEKDAY_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const

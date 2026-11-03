/**
 * Critical-care rules — pure functions, no Prisma and no clock of their own.
 *
 * Everything here is deliberately small and testable: the ESI mapping, the
 * early-warning score, GCS arithmetic, theatre conflict detection, the fluid
 * balance and the MAR summary. The action layer calls these so the same rule is
 * used by the board, the chart and the tests.
 */
import type { TriageLevel } from "@/generated/prisma/client"

export const TRIAGE_LEVELS = [
  "RESUSCITATION",
  "EMERGENT",
  "URGENT",
  "LESS_URGENT",
  "NON_URGENT",
] as const

export const TRIAGE_LABELS: Record<TriageLevel, string> = {
  RESUSCITATION: "ESI 1 · Resuscitation",
  EMERGENT: "ESI 2 · Emergent",
  URGENT: "ESI 3 · Urgent",
  LESS_URGENT: "ESI 4 · Less urgent",
  NON_URGENT: "ESI 5 · Non-urgent",
}

export const TRIAGE_SHORT: Record<TriageLevel, string> = {
  RESUSCITATION: "ESI 1",
  EMERGENT: "ESI 2",
  URGENT: "ESI 3",
  LESS_URGENT: "ESI 4",
  NON_URGENT: "ESI 5",
}

/** ESI number for a level — 1 is the sickest. */
export function esiScore(level: TriageLevel): number {
  return TRIAGE_LEVELS.indexOf(level) + 1
}

/** The level for an ESI number, clamped into range. */
export function esiLevel(score: number): TriageLevel {
  const index = Math.min(Math.max(Math.round(score), 1), 5) - 1
  return TRIAGE_LEVELS[index] as TriageLevel
}

/** Sort key: the sickest patient first. */
export function triageRank(level: TriageLevel | null | undefined): number {
  return level ? esiScore(level) : 9
}

/** ESI 1 and 2 are seen immediately — the board flags them red. */
export function isCriticalTriage(level: TriageLevel | null | undefined): boolean {
  return level === "RESUSCITATION" || level === "EMERGENT"
}

/** Maximum clinically acceptable wait per level, in minutes. */
export const TRIAGE_TARGET_MINUTES: Record<TriageLevel, number> = {
  RESUSCITATION: 0,
  EMERGENT: 10,
  URGENT: 30,
  LESS_URGENT: 60,
  NON_URGENT: 120,
}

/**
 * How long a patient has been waiting past their target. Negative means they are
 * still inside the window.
 */
export function minutesBeyondTarget(
  level: TriageLevel | null,
  arrivedAt: Date,
  now: Date
): number | null {
  if (!level) return null
  const waited = Math.floor((now.getTime() - arrivedAt.getTime()) / 60_000)
  return waited - TRIAGE_TARGET_MINUTES[level]
}

export interface EarlyWarningVitals {
  respRate?: number | null
  spo2?: number | null
  /** 0 = on room air, otherwise litres/minute or FiO2 percent. */
  oxygen?: number | null
  systolic?: number | null
  pulse?: number | null
  temperatureC?: number | null
  /** True when the patient is confused (new onset). */
  confused?: boolean | null
}

export interface EarlyWarningResult {
  score: number
  band: "low" | "low-medium" | "medium" | "high"
  parts: { label: string; points: number }[]
  /** True when any single parameter scores 3 — the patient needs review now. */
  redFlag: boolean
}

/**
 * A NEWS2-style aggregate score. It is not a diagnosis: it ranks how closely the
 * patient needs watching and is shown next to the vitals the nurse just entered.
 */
export function earlyWarningScore(vitals: EarlyWarningVitals): EarlyWarningResult {
  const parts: { label: string; points: number }[] = []

  const rr = vitals.respRate
  if (typeof rr === "number") {
    const points = rr <= 8 ? 3 : rr <= 11 ? 1 : rr <= 20 ? 0 : rr <= 24 ? 2 : 3
    parts.push({ label: `Respiratory rate ${rr}`, points })
  }

  const spo2 = vitals.spo2
  if (typeof spo2 === "number") {
    const onOxygen = typeof vitals.oxygen === "number" && vitals.oxygen > 0
    const points = spo2 >= 96 ? 0 : spo2 >= 94 ? 1 : spo2 >= 92 ? 2 : 3
    parts.push({ label: `SpO₂ ${spo2}%${onOxygen ? " on O₂" : ""}`, points: onOxygen && points > 0 ? Math.min(points + 1, 3) : points })
  }

  const systolic = vitals.systolic
  if (typeof systolic === "number") {
    const points =
      systolic <= 90 ? 3 : systolic <= 100 ? 2 : systolic <= 110 ? 1 : systolic <= 219 ? 0 : 3
    parts.push({ label: `Systolic ${systolic}`, points })
  }

  const pulse = vitals.pulse
  if (typeof pulse === "number") {
    const points =
      pulse <= 40 ? 3 : pulse <= 50 ? 1 : pulse <= 90 ? 0 : pulse <= 110 ? 1 : pulse <= 130 ? 2 : 3
    parts.push({ label: `Pulse ${pulse}`, points })
  }

  const temp = vitals.temperatureC
  if (typeof temp === "number") {
    const points = temp <= 35 ? 3 : temp <= 36 ? 1 : temp <= 38 ? 0 : temp <= 39 ? 1 : 2
    parts.push({ label: `Temperature ${temp}°C`, points })
  }

  if (vitals.confused) parts.push({ label: "New confusion", points: 3 })

  const score = parts.reduce((sum, part) => sum + part.points, 0)
  const band: EarlyWarningResult["band"] =
    score >= 7 ? "high" : score >= 5 ? "medium" : score >= 1 ? "low-medium" : "low"

  return {
    score,
    band,
    parts,
    redFlag: parts.some((part) => part.points >= 3),
  }
}

/** A score of 5+, or any single red-flag parameter, means escalate. */
export function needsEscalation(result: EarlyWarningResult): boolean {
  return result.score >= 5 || result.redFlag
}

/** Glasgow coma scale: 3 (deeply unresponsive) to 15 (alert). */
export function gcsTotal(eye?: number | null, verbal?: number | null, motor?: number | null): number | null {
  if (typeof eye !== "number" || typeof verbal !== "number" || typeof motor !== "number") return null
  if (eye < 1 || eye > 4 || verbal < 1 || verbal > 5 || motor < 1 || motor > 6) return null
  return eye + verbal + motor
}

export function gcsSeverity(total: number | null): "severe" | "moderate" | "mild" | null {
  if (total === null) return null
  if (total <= 8) return "severe"
  if (total <= 12) return "moderate"
  return "mild"
}

export interface TheatreWindow {
  id?: string
  theatreId: string
  plannedStart: Date
  plannedEnd: Date | null
  status: string
}

/**
 * Theatre conflicts: a new booking overlapping an existing live one on the same
 * theatre. Cancelled and completed cases never conflict.
 */
export function theatreConflicts(
  existing: TheatreWindow[],
  candidate: TheatreWindow,
  defaultMinutes = 60
): TheatreWindow[] {
  const start = candidate.plannedStart.getTime()
  const end = (candidate.plannedEnd ?? new Date(start + defaultMinutes * 60_000)).getTime()

  return existing.filter((row) => {
    if (row.id && candidate.id && row.id === candidate.id) return false
    if (row.theatreId !== candidate.theatreId) return false
    if (row.status === "CANCELLED" || row.status === "COMPLETED") return false
    const rowStart = row.plannedStart.getTime()
    const rowEnd = (row.plannedEnd ?? new Date(rowStart + defaultMinutes * 60_000)).getTime()
    return start < rowEnd && rowStart < end
  })
}

export interface FluidEntry {
  type: "INTAKE" | "OUTPUT"
  category: string
  volumeMl: number
}

export interface FluidBalance {
  intake: number
  output: number
  balance: number
  intakeByCategory: Record<string, number>
  outputByCategory: Record<string, number>
}

/** Day's fluid balance, positive means the patient is holding water. */
export function fluidBalance(entries: FluidEntry[]): FluidBalance {
  const intakeByCategory: Record<string, number> = {}
  const outputByCategory: Record<string, number> = {}
  let intake = 0
  let output = 0

  for (const entry of entries) {
    const volume = Math.max(0, Math.round(entry.volumeMl))
    if (entry.type === "INTAKE") {
      intake += volume
      intakeByCategory[entry.category] = (intakeByCategory[entry.category] ?? 0) + volume
    } else {
      output += volume
      outputByCategory[entry.category] = (outputByCategory[entry.category] ?? 0) + volume
    }
  }

  return { intake, output, balance: intake - output, intakeByCategory, outputByCategory }
}

export interface MarEntry {
  status: "DUE" | "GIVEN" | "HELD" | "REFUSED" | "MISSED" | "CANCELLED"
  scheduledAt: Date
}

export interface MarSummary {
  due: number
  given: number
  held: number
  refused: number
  missed: number
  cancelled: number
  /** Doses still charted DUE whose time has already passed. */
  overdue: number
  /** Share of the non-cancelled doses that were given, 0–100. */
  compliance: number
}

/** Compliance is measured on doses that were actually due, not on cancelled ones. */
export function summariseMar(entries: MarEntry[], now: Date): MarSummary {
  const counts = { due: 0, given: 0, held: 0, refused: 0, missed: 0, cancelled: 0, overdue: 0 }
  for (const entry of entries) {
    switch (entry.status) {
      case "DUE":
        counts.due += 1
        if (entry.scheduledAt.getTime() < now.getTime()) counts.overdue += 1
        break
      case "GIVEN":
        counts.given += 1
        break
      case "HELD":
        counts.held += 1
        break
      case "REFUSED":
        counts.refused += 1
        break
      case "MISSED":
        counts.missed += 1
        break
      case "CANCELLED":
        counts.cancelled += 1
        break
    }
  }
  const dueDoses = counts.given + counts.held + counts.refused + counts.missed + counts.overdue
  const compliance = dueDoses === 0 ? 100 : Math.round((counts.given / dueDoses) * 100)
  return { ...counts, compliance }
}

export type Shift = "MORNING" | "EVENING" | "NIGHT"

export const SHIFT_LABELS: Record<Shift, string> = {
  MORNING: "Morning (07:00–15:00)",
  EVENING: "Evening (15:00–23:00)",
  NIGHT: "Night (23:00–07:00)",
}

/** The nursing shift a wall-clock hour belongs to. */
export function shiftForHour(hour: number): Shift {
  if (hour >= 7 && hour < 15) return "MORNING"
  if (hour >= 15 && hour < 23) return "EVENING"
  return "NIGHT"
}

export function shiftForDate(date: Date, timeZone = "Asia/Kolkata"): Shift {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone }).format(date)
  )
  return shiftForHour(hour)
}

/** A case is "late" when it was scheduled to start and has not. */
export function isCaseLate(
  surgery: { status: string; plannedStart: Date; actualStart: Date | null },
  now: Date,
  graceMinutes = 15
): boolean {
  if (surgery.actualStart || surgery.status === "CANCELLED" || surgery.status === "COMPLETED") {
    return false
  }
  return now.getTime() - surgery.plannedStart.getTime() > graceMinutes * 60_000
}

/** Hours elapsed since a wall-clock instant — used for "how long in the unit". */
export function hoursSince(start: Date, now: Date = new Date()): number {
  return Math.max(1, Math.round((now.getTime() - start.getTime()) / 3_600_000))
}

/** Minutes elapsed since a wall-clock instant. */
export function minutesSince(start: Date, now: Date = new Date()): number {
  return Math.max(0, Math.round((now.getTime() - start.getTime()) / 60_000))
}

/** Minutes a completed case actually took, or null while it is still running. */
export function caseDurationMinutes(start: Date | null, end: Date | null): number | null {
  if (!start || !end) return null
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 60_000))
}

/** Theatre utilisation for a day: booked minutes over the open hours available. */
export function theatreUtilisation(
  cases: { theatreId: string | null; plannedStart: Date; plannedEnd: Date | null }[],
  theatreIds: string[],
  openHours = 12
): { bookedMinutes: number; availableMinutes: number; percent: number } {
  const bookedMinutes = cases.reduce((sum, row) => {
    if (!row.theatreId || !theatreIds.includes(row.theatreId)) return sum
    const end = row.plannedEnd ?? new Date(row.plannedStart.getTime() + 60 * 60_000)
    return sum + Math.max(0, Math.round((end.getTime() - row.plannedStart.getTime()) / 60_000))
  }, 0)
  const availableMinutes = theatreIds.length * openHours * 60
  const percent = availableMinutes === 0 ? 0 : Math.round((bookedMinutes / availableMinutes) * 100)
  return { bookedMinutes, availableMinutes, percent }
}

// ─── Medication administration ──────────────────────────────────────────────

export const FREQUENCY_HOURS: Record<string, number[]> = {
  OD: [8],
  BD: [8, 20],
  TDS: [8, 14, 20],
  QID: [6, 12, 18, 22],
  HS: [22],
  OM: [8],
  NOCTE: [22],
}

/** Frequencies that must never be scheduled — they are given on demand. */
export const PRN_FREQUENCIES = ["SOS", "PRN", "STAT"]

export function isPrnFrequency(frequency: string): boolean {
  return PRN_FREQUENCIES.includes(frequency.trim().toUpperCase())
}

/**
 * Planned administration hours for a prescription frequency.
 *
 * Handles the two notations Indian hospitals actually write: the code form
 * (`OD`, `BD`, `TDS`, `QID`, `HS`) and the `1-0-1` slot form, where each non-zero
 * slot means one dose at morning, afternoon or night. Anything unrecognised is
 * treated as once daily rather than silently dropping doses.
 */
export function doseHoursForFrequency(frequency: string): number[] {
  const value = frequency.trim().toUpperCase()
  if (isPrnFrequency(value)) return []

  const slots = value.match(/^(\d+)-(\d+)-(\d+)$/)
  if (slots) {
    const hours: number[] = []
    if (Number(slots[1]) > 0) hours.push(8)
    if (Number(slots[2]) > 0) hours.push(14)
    if (Number(slots[3]) > 0) hours.push(20)
    return hours.length > 0 ? hours : [8]
  }

  return FREQUENCY_HOURS[value] ?? [8]
}

export interface MarScheduleEntry {
  scheduledAt: Date
  doseNumber: number
}

/**
 * Lays out a prescription line's doses for the next `days` days, starting at
 * midnight of `from`. Used when the ward opens the MAR, never at chart time.
 */
export function buildMarSchedule(
  frequency: string,
  from: Date,
  days = 1,
  timeZone = "Asia/Kolkata"
): MarScheduleEntry[] {
  const hours = doseHoursForFrequency(frequency)
  if (hours.length === 0 || days <= 0) return []

  const entries: MarScheduleEntry[] = []
  const dayStart = new Date(from)
  dayStart.setHours(0, 0, 0, 0)

  for (let day = 0; day < days; day += 1) {
    for (const hour of hours) {
      const at = new Date(dayStart)
      at.setDate(at.getDate() + day)
      at.setHours(hour, 0, 0, 0)
      entries.push({ scheduledAt: at, doseNumber: entries.length + 1 })
    }
  }
  void timeZone
  return entries
}

/** Doses still due inside the next `minutes` — what the nurse's worklist shows. */
export function dueSoon(
  entries: { scheduledAt: Date; status: string }[],
  now: Date,
  minutes = 60
): typeof entries {
  const limit = now.getTime() + minutes * 60_000
  return entries.filter(
    (entry) =>
      entry.status === "DUE" &&
      entry.scheduledAt.getTime() <= limit &&
      entry.scheduledAt.getTime() >= now.getTime() - 24 * 60 * 60_000
  )
}

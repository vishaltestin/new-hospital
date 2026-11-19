/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Vitals arithmetic — the numbers a clinician reads off the chart, not off a
 * calculator.
 *
 * Everything here is a pure function so the observation panel, the growth chart
 * and the test suite all agree. Weights arrive from Prisma as `Decimal`, so the
 * helpers take `unknown` and coerce defensively rather than trusting the caller.
 *
 * **Adult BMI cut-offs are the Indian (ICMR/WHO Asia-Pacific) ones**, not the
 * American ones: overweight starts at 23, obesity at 25. A Chennai clinic that
 * used 25/30 would call a large part of its at-risk population "normal".
 * ─────────────────────────────────────────────────────────────────────────────
 */

export type Numeric = number | string | { toString(): string } | null | undefined

/** Coerces anything Prisma might hand over — `Decimal`, string, number — to a number. */
export function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (typeof value === "object" && typeof (value as { toString(): string }).toString === "function") {
    const parsed = Number.parseFloat((value as { toString(): string }).toString())
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

const num = toNumberOrNull

/** Body-mass index, one decimal. Null when either measurement is missing. */
export function bmi(weightKg: Numeric, heightCm: Numeric): number | null {
  const weight = num(weightKg)
  const height = num(heightCm)
  if (weight === null || height === null) return null
  if (weight <= 0 || height <= 0) return null
  const metres = height / 100
  const value = weight / (metres * metres)
  if (!Number.isFinite(value)) return null
  return Math.round(value * 10) / 10
}

export type BmiKey = "UNDERWEIGHT" | "NORMAL" | "OVERWEIGHT" | "OBESE"

export interface BmiBand {
  key: BmiKey
  label: string
  /** Upper bound (exclusive) of the band. */
  upTo: number
  tone: "warn" | "good" | "caution" | "bad"
}

export const BMI_BANDS: readonly BmiBand[] = [
  { key: "UNDERWEIGHT", label: "Underweight", upTo: 18.5, tone: "warn" },
  { key: "NORMAL", label: "Normal", upTo: 23, tone: "good" },
  { key: "OVERWEIGHT", label: "Overweight", upTo: 25, tone: "caution" },
  { key: "OBESE", label: "Obese", upTo: Number.POSITIVE_INFINITY, tone: "bad" },
]

/** The band a BMI falls in, using the Asian-Indian cut-offs. */
export function bmiBand(value: Numeric): BmiBand | null {
  const parsed = num(value)
  if (parsed === null || parsed <= 0) return null
  return BMI_BANDS.find((band) => parsed < band.upTo) ?? BMI_BANDS[BMI_BANDS.length - 1]
}

/**
 * Whether an adult BMI reading may be interpreted at all.
 *
 * Under 18 the number is not a diagnosis: paediatric BMI is read against
 * age-and-sex percentile curves, which this build does not carry. Rather than
 * invent them, the chart plots the trend and says so.
 */
export function bmiInterpretable(ageYears: number | null): boolean {
  return ageYears === null || ageYears >= 18
}

/** Body surface area (Mosteller) — the number chemotherapy is dosed on. */
export function bsaMosteller(weightKg: Numeric, heightCm: Numeric): number | null {
  const weight = num(weightKg)
  const height = num(heightCm)
  if (weight === null || height === null || weight <= 0 || height <= 0) return null
  return Math.round(Math.sqrt((weight * height) / 3600) * 100) / 100
}

/** Mean arterial pressure, the perfusion number nurses chart by hand. */
export function meanArterialPressure(systolic: Numeric, diastolic: Numeric): number | null {
  const high = num(systolic)
  const low = num(diastolic)
  if (high === null || low === null) return null
  return Math.round((low + (high - low) / 3) * 10) / 10
}

/** Age in whole years at a given instant; null when the date of birth is unknown. */
export function ageAt(dateOfBirth: Date | string | null | undefined, at: Date = new Date()): number | null {
  if (!dateOfBirth) return null
  const dob = typeof dateOfBirth === "string" ? new Date(dateOfBirth) : dateOfBirth
  if (Number.isNaN(dob.getTime())) return null
  let years = at.getUTCFullYear() - dob.getUTCFullYear()
  const monthDelta = at.getUTCMonth() - dob.getUTCMonth()
  if (monthDelta < 0 || (monthDelta === 0 && at.getUTCDate() < dob.getUTCDate())) years -= 1
  return Math.max(0, years)
}

export interface VitalsPoint {
  id: string
  recordedAt: Date
  weightKg: number | null
  heightCm: number | null
  bmi: number | null
  systolic: number | null
  diastolic: number | null
  pulse: number | null
  respRate: number | null
  temperatureC: number | null
  spo2: number | null
  painScore: number | null
  randomGlucose: number | null
}

export interface VitalsRowLike {
  id: string
  recordedAt: Date | string
  /** Prisma hands over `Decimal`, which arrives here as `unknown`. */
  weightKg?: unknown
  heightCm?: unknown
  systolic?: number | null
  diastolic?: number | null
  pulse?: number | null
  respRate?: number | null
  temperatureC?: unknown
  spo2?: number | null
  painScore?: number | null
  randomGlucose?: unknown
}

/** Normalises database rows into chart points, oldest first, BMI computed. */
export function toVitalsPoints(rows: readonly VitalsRowLike[]): VitalsPoint[] {
  return rows
    .map((row) => {
      const weight = num(row.weightKg)
      const height = num(row.heightCm)
      return {
        id: row.id,
        recordedAt: typeof row.recordedAt === "string" ? new Date(row.recordedAt) : row.recordedAt,
        weightKg: weight,
        heightCm: height,
        bmi: bmi(weight, height),
        systolic: row.systolic ?? null,
        diastolic: row.diastolic ?? null,
        pulse: row.pulse ?? null,
        respRate: row.respRate ?? null,
        temperatureC: num(row.temperatureC),
        spo2: row.spo2 ?? null,
        painScore: row.painScore ?? null,
        randomGlucose: num(row.randomGlucose),
      }
    })
    .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime())
}

/**
 * Weight carried forward: the most recent reading that actually has a weight.
 * A visit where nobody weighed the patient should not blank the chart.
 */
export function lastWeight(points: readonly VitalsPoint[]): { value: number; at: Date } | null {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    if (points[index].weightKg !== null) {
      return { value: points[index].weightKg!, at: points[index].recordedAt }
    }
  }
  return null
}

export function lastHeight(points: readonly VitalsPoint[]): { value: number; at: Date } | null {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    if (points[index].heightCm !== null) {
      return { value: points[index].heightCm!, at: points[index].recordedAt }
    }
  }
  return null
}

export interface WeightChange {
  fromKg: number
  toKg: number
  deltaKg: number
  /** Signed percentage of the starting weight. */
  percent: number
  days: number
  from: Date
  to: Date
}

/**
 * Change between the first and last weigh-in. A loss of more than 5% of body
 * weight in a month is a clinical finding, so the number is worth carrying.
 */
export function weightChange(points: readonly VitalsPoint[], windowDays?: number): WeightChange | null {
  const weighed = points.filter((point) => point.weightKg !== null)
  if (weighed.length < 2) return null

  const last = weighed[weighed.length - 1]
  let first = weighed[0]

  if (windowDays !== undefined) {
    const floor = last.recordedAt.getTime() - windowDays * 86_400_000
    // The earliest weighing *inside* the window that is not the final one; if
    // the window holds only the last reading, compare against the series start
    // rather than reporting a zero change.
    first =
      weighed.find(
        (point) => point !== last && point.recordedAt.getTime() >= floor
      ) ?? first
  }

  if (first === last) return null

  const delta = Math.round((last.weightKg! - first.weightKg!) * 100) / 100
  const days = Math.max(0, Math.round((last.recordedAt.getTime() - first.recordedAt.getTime()) / 86_400_000))
  return {
    fromKg: first.weightKg!,
    toKg: last.weightKg!,
    deltaKg: delta,
    percent: first.weightKg ? Math.round((delta / first.weightKg!) * 1000) / 10 : 0,
    days,
    from: first.recordedAt,
    to: last.recordedAt,
  }
}

export interface GrowthVelocity {
  kgPerMonth: number | null
  cmPerYear: number | null
  spanDays: number
}

/**
 * Growth velocity between two readings at least a fortnight apart — what a
 * paediatrician actually tracks when a child "looks small for age". Too short a
 * span and the number is noise, so it returns nulls rather than a fake slope.
 */
export function growthVelocity(points: readonly VitalsPoint[]): GrowthVelocity | null {
  const usable = points.filter((point) => point.weightKg !== null || point.heightCm !== null)
  if (usable.length < 2) return null

  const first = usable[0]
  const last = usable[usable.length - 1]
  const spanDays = (last.recordedAt.getTime() - first.recordedAt.getTime()) / 86_400_000
  if (spanDays < 14) return { kgPerMonth: null, cmPerYear: null, spanDays: Math.round(spanDays) }

  const months = spanDays / 30.4375
  const kgPerMonth =
    first.weightKg !== null && last.weightKg !== null
      ? Math.round(((last.weightKg - first.weightKg) / months) * 100) / 100
      : null
  const cmPerYear =
    first.heightCm !== null && last.heightCm !== null
      ? Math.round(((last.heightCm - first.heightCm) / (spanDays / 365.25)) * 10) / 10
      : null

  return { kgPerMonth, cmPerYear, spanDays: Math.round(spanDays) }
}

/** Little-person flag, used to decide which chart to draw. */
export function isPaediatric(ageYears: number | null): boolean {
  return ageYears !== null && ageYears < 18
}

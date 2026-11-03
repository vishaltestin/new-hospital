/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Workforce rules — attendance, leave, statutory deductions and the payslip.
 *
 * Everything here is pure: no Prisma, no `"use server"`, no clock. The actions
 * read the database and hand the numbers in; the tests call the same functions
 * directly with hand-written fixtures. Money is rupees-and-paise in `number`
 * for the duration of a calculation and is rounded **once**, half-up, at the
 * point a line is written — never twice, and never in the UI.
 *
 * The statutory figures are the Indian defaults the seed writes into Settings
 * (PF 12% of basic capped at ₹15,000, ESI 0.75% below ₹21,000, Delhi
 * professional tax, new-regime income tax with the ₹75,000 standard deduction
 * and the §87A rebate). They are deliberately plain functions so a hospital in
 * another state changes a slab in one place.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export type Money = number

export const MINUTES_PER_DAY = 8 * 60
export const DAYS_PER_MONTH_FOR_OT = 26

// ─── Rounding ────────────────────────────────────────────────────────────────

/** Half-up to two decimals, tolerant of binary-float noise. */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0
  const scaled = Math.round((value + Number.EPSILON) * 100) / 100
  return Object.is(scaled, -0) ? 0 : scaled
}

/** Half-up to whole rupees — used for statutory amounts that are filed in rupees. */
export function roundRupee(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round(value + Number.EPSILON)
}

export function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

// ─── Calendar ────────────────────────────────────────────────────────────────

/** Days in the month containing `date` (month is 0-indexed, JS style). */
export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
}

/** `YYYY-MM-DD` for a Date read in UTC — the ledger's canonical day key. */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** Every calendar day from `fromISO` to `toISO`, inclusive. */
export function eachDay(fromISO: string, toISO: string): string[] {
  const days: string[] = []
  const start = new Date(`${fromISO}T00:00:00.000Z`)
  const end = new Date(`${toISO}T00:00:00.000Z`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return days
  for (let cursor = start.getTime(); cursor <= end.getTime(); cursor += 86_400_000) {
    days.push(new Date(cursor).toISOString().slice(0, 10))
  }
  return days
}

/** JS day number (0 = Sunday) for an ISO day. */
export function dayOfWeek(iso: string): number {
  return new Date(`${iso}T00:00:00.000Z`).getUTCDay()
}

/** Parses "0,6" into a set of day numbers. */
export function parseWeeklyOff(value: string | null | undefined): Set<number> {
  const days = new Set<number>()
  for (const part of (value ?? "").split(",")) {
    const day = Number(part.trim())
    if (part.trim() !== "" && Number.isInteger(day) && day >= 0 && day <= 6) days.add(day)
  }
  return days
}

/**
 * Leave days across a range, counting calendar days but skipping the weekly
 * off, the holidays and — for a half day — only the first day counts as 0.5.
 */
export function leaveDaysCount(
  fromISO: string,
  toISO: string,
  options: {
    weeklyOff?: Iterable<number>
    holidays?: Iterable<string>
    isHalfDay?: boolean
  } = {}
): number {
  const off = new Set(options.weeklyOff ?? [])
  const holidays = new Set(options.holidays ?? [])
  const working = eachDay(fromISO, toISO).filter(
    (day) => !off.has(dayOfWeek(day)) && !holidays.has(day)
  )
  if (working.length === 0) return 0
  if (options.isHalfDay) return 0.5
  return working.length
}

// ─── Attendance ──────────────────────────────────────────────────────────────

export interface AttendanceLike {
  status: string
  workedMinutes?: number | null
  overtimeMinutes?: number | null
  lateMinutes?: number | null
}

export interface AttendanceSummary {
  marked: number
  presentDays: number
  halfDays: number
  absentDays: number
  leaveDays: number
  weekOffDays: number
  holidayDays: number
  onDutyDays: number
  /** Days that earn pay: present, on duty, paid leave, weekly off, holiday. */
  payableDays: number
  /** Loss of pay: a full absence counts 1, a half day counts 0.5. */
  lopDays: number
  workedMinutes: number
  overtimeMinutes: number
  lateMinutes: number
  attendanceRate: number
}

const PAYABLE_ONE = new Set(["PRESENT", "ON_DUTY", "LEAVE", "WEEK_OFF", "HOLIDAY"])

/**
 * Rolls a month of attendance rows into the numbers payroll needs.
 *
 * `payableDays` is never allowed above the number of rows marked, so a month
 * with three rows can never pay for thirty days; the caller pads the rest of
 * the month from the roster (or leaves it as LOP) deliberately.
 */
export function attendanceSummary(records: readonly AttendanceLike[]): AttendanceSummary {
  const summary: AttendanceSummary = {
    marked: records.length,
    presentDays: 0,
    halfDays: 0,
    absentDays: 0,
    leaveDays: 0,
    weekOffDays: 0,
    holidayDays: 0,
    onDutyDays: 0,
    payableDays: 0,
    lopDays: 0,
    workedMinutes: 0,
    overtimeMinutes: 0,
    lateMinutes: 0,
    attendanceRate: 0,
  }

  for (const record of records) {
    const status = record.status.toUpperCase()
    if (PAYABLE_ONE.has(status)) summary.payableDays += 1
    switch (status) {
      case "PRESENT":
        summary.presentDays += 1
        break
      case "HALF_DAY":
        summary.halfDays += 1
        summary.payableDays += 0.5
        summary.lopDays += 0.5
        break
      case "ABSENT":
        summary.absentDays += 1
        summary.lopDays += 1
        break
      case "LEAVE":
        summary.leaveDays += 1
        break
      case "WEEK_OFF":
        summary.weekOffDays += 1
        break
      case "HOLIDAY":
        summary.holidayDays += 1
        break
      case "ON_DUTY":
        summary.onDutyDays += 1
        break
      default:
        break
    }
    summary.workedMinutes += Math.max(0, record.workedMinutes ?? 0)
    summary.overtimeMinutes += Math.max(0, record.overtimeMinutes ?? 0)
    summary.lateMinutes += Math.max(0, record.lateMinutes ?? 0)
  }

  summary.payableDays = round2(summary.payableDays)
  summary.lopDays = round2(summary.lopDays)

  const countable = summary.presentDays + summary.halfDays + summary.absentDays + summary.leaveDays
  summary.attendanceRate =
    countable === 0
      ? 0
      : round2(((summary.presentDays + summary.halfDays * 0.5 + summary.onDutyDays) / countable) * 100)

  return summary
}

/** Overtime booked beyond the standard day, rounded down to whole minutes. */
export function overtimeFor(workedMinutes: number, standardMinutes = MINUTES_PER_DAY): number {
  return Math.max(0, Math.floor(workedMinutes) - standardMinutes)
}

export interface OvertimeRates {
  daysPerMonth?: number
  minutesPerDay?: number
  multiplier?: number
}

/** Overtime at a multiple of the ordinary hourly rate. */
export function overtimePay(
  monthlyBasic: number,
  overtimeMinutes: number,
  rates: OvertimeRates = {}
): number {
  const days = rates.daysPerMonth ?? DAYS_PER_MONTH_FOR_OT
  const minutesPerDay = rates.minutesPerDay ?? MINUTES_PER_DAY
  const multiplier = rates.multiplier ?? 1.5
  if (monthlyBasic <= 0 || overtimeMinutes <= 0 || days <= 0 || minutesPerDay <= 0) return 0
  const minuteRate = monthlyBasic / (days * minutesPerDay)
  return round2(minuteRate * overtimeMinutes * multiplier)
}

// ─── Statutory ───────────────────────────────────────────────────────────────

export const PF_WAGE_CEILING = 15_000
export const PF_EMPLOYEE_RATE = 0.12
export const PF_EMPLOYER_RATE = 0.12
export const ESI_WAGE_CEILING = 21_000
export const ESI_EMPLOYEE_RATE = 0.0075
export const ESI_EMPLOYER_RATE = 0.0325

export interface TaxSlab {
  /** Upper bound of the slab, in rupees of annual taxable income. */
  upTo: number
  rate: number
}

/** New-regime slabs for FY 2025-26 (AY 2026-27). */
export const NEW_REGIME_SLABS: readonly TaxSlab[] = [
  { upTo: 400_000, rate: 0 },
  { upTo: 800_000, rate: 0.05 },
  { upTo: 1_200_000, rate: 0.1 },
  { upTo: 1_600_000, rate: 0.15 },
  { upTo: 2_000_000, rate: 0.2 },
  { upTo: 2_400_000, rate: 0.25 },
  { upTo: Number.POSITIVE_INFINITY, rate: 0.3 },
]

export const STANDARD_DEDUCTION = 75_000
export const REBATE_87A_LIMIT = 1_200_000
export const REBATE_87A_MAX = 60_000
export const CESS_RATE = 0.04

/** Provident fund — employee's share on basic, capped at the statutory ceiling. */
export function employeePf(basic: number): number {
  const wage = Math.min(Math.max(0, basic), PF_WAGE_CEILING)
  return roundRupee(wage * PF_EMPLOYEE_RATE)
}

/** The employer's matching contribution — a cost, never part of net pay. */
export function employerPf(basic: number): number {
  const wage = Math.min(Math.max(0, basic), PF_WAGE_CEILING)
  return roundRupee(wage * PF_EMPLOYER_RATE)
}

/** ESI applies only while the monthly gross stays at or below the ceiling. */
export function employeeEsi(gross: number): number {
  if (gross <= 0 || gross > ESI_WAGE_CEILING) return 0
  return roundRupee(gross * ESI_EMPLOYEE_RATE)
}

export function employerEsi(gross: number): number {
  if (gross <= 0 || gross > ESI_WAGE_CEILING) return 0
  return roundRupee(gross * ESI_EMPLOYER_RATE)
}

export interface PtSlab {
  /** Gross monthly wage at or below which this slab applies. */
  upTo: number
  amount: number
}

/** Delhi's professional tax: nil up to ₹15,000, ₹150 to ₹20,000, ₹200 above. */
export const DELHI_PT_SLABS: readonly PtSlab[] = [
  { upTo: 15_000, amount: 0 },
  { upTo: 20_000, amount: 150 },
  { upTo: Number.POSITIVE_INFINITY, amount: 200 },
]

export function professionalTax(gross: number, slabs: readonly PtSlab[] = DELHI_PT_SLABS): number {
  if (gross <= 0) return 0
  for (const slab of slabs) {
    if (gross <= slab.upTo) return slab.amount
  }
  return 0
}

/** Slab tax on an annual taxable income, before rebate and cess. */
export function slabTax(taxableAnnual: number, slabs: readonly TaxSlab[] = NEW_REGIME_SLABS): number {
  let tax = 0
  let floor = 0
  for (const slab of slabs) {
    if (taxableAnnual <= floor) break
    const slice = Math.min(taxableAnnual, slab.upTo) - floor
    if (slice > 0) tax += slice * slab.rate
    floor = slab.upTo
  }
  return tax
}

/**
 * Annual income tax under the new regime: standard deduction, slab tax, the
 * §87A rebate and the 4% health-and-education cess.
 */
export function annualIncomeTax(
  annualGross: number,
  options: { standardDeduction?: number; slabs?: readonly TaxSlab[] } = {}
): number {
  const deduction = options.standardDeduction ?? STANDARD_DEDUCTION
  const taxable = Math.max(0, annualGross - deduction)
  let tax = slabTax(taxable, options.slabs ?? NEW_REGIME_SLABS)
  if (taxable <= REBATE_87A_LIMIT) tax = Math.max(0, tax - REBATE_87A_MAX)
  const withCess = tax * (1 + CESS_RATE)
  return roundRupee(withCess)
}

/** The monthly TDS to withhold against an annual gross. */
export function monthlyTds(annualGross: number): number {
  if (annualGross <= 0) return 0
  return roundRupee(annualIncomeTax(annualGross) / 12)
}

// ─── Payslip ─────────────────────────────────────────────────────────────────

export type SalaryLineKind = "EARNING" | "DEDUCTION" | "EMPLOYER"

export interface StructureLineInput {
  kind: SalaryLineKind
  code: string
  name: string
  amount: number
  isTaxable?: boolean
  sortOrder?: number
}

export interface PayslipLineResult {
  kind: SalaryLineKind
  code: string
  name: string
  amount: Money
  note?: string
}

export interface PayslipInput {
  /** Days in the pay month. */
  daysInMonth: number
  /** Days that earn pay, after loss of pay. */
  payableDays: number
  lines: readonly StructureLineInput[]
  overtimeMinutes?: number
  overtimeEligible?: boolean
  /** Statutory deductions apply (PF/ESI/PT/TDS). */
  statutory?: boolean
  /** Turn statutory deductions off for a contractor, on for staff. */
  applyPf?: boolean
  applyEsi?: boolean
  applyPt?: boolean
  applyTds?: boolean
}

export interface PayslipResult {
  lines: PayslipLineResult[]
  grossEarnings: Money
  totalDeductions: Money
  netPay: Money
  employerPf: Money
  employerEsi: Money
  basic: Money
  taxableGross: Money
  /** Days actually paid, mirrored back for the caller's convenience. */
  payableDays: number
  lopDays: number
}

/**
 * Builds one payslip from a salary structure and the month's payable days.
 *
 * The order is fixed and deliberate: earnings (prorated, then overtime) →
 * statutory deductions computed on the *prorated* wage → other deductions the
 * structure carries → net. A structure with no basic line still yields a
 * coherent payslip, because PF falls back to the first earning line.
 */
export function computePayslip(input: PayslipInput): PayslipResult {
  const daysInMonth = Math.max(1, input.daysInMonth)
  const payableDays = Math.min(Math.max(0, input.payableDays), daysInMonth)
  const factor = payableDays / daysInMonth

  const structure = [...input.lines].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
  const earnings = structure.filter((line) => line.kind === "EARNING")
  const otherDeductions = structure.filter((line) => line.kind === "DEDUCTION")
  const employerLines = structure.filter((line) => line.kind === "EMPLOYER")

  const basicLine =
    earnings.find((line) => line.code.toUpperCase() === "BASIC") ?? earnings[0] ?? null
  const basic = basicLine ? round2(basicLine.amount * factor) : 0

  const result: PayslipLineResult[] = []
  let gross = 0
  let taxable = 0

  for (const line of earnings) {
    const amount = round2(line.amount * factor)
    if (amount <= 0) continue
    result.push({ kind: "EARNING", code: line.code, name: line.name, amount })
    gross += amount
    if (line.isTaxable ?? true) taxable += amount
  }

  const overtime =
    input.overtimeEligible && (input.overtimeMinutes ?? 0) > 0
      ? overtimePay(basic, input.overtimeMinutes ?? 0)
      : 0
  if (overtime > 0) {
    result.push({
      kind: "EARNING",
      code: "OT",
      name: "Overtime",
      amount: overtime,
      note: `${input.overtimeMinutes} minutes at 1.5×`,
    })
    gross += overtime
    taxable += overtime
  }

  let deductions = 0
  const addDeduction = (code: string, name: string, amount: number, note?: string) => {
    const value = round2(amount)
    if (value <= 0) return
    result.push({ kind: "DEDUCTION", code, name, amount: value, note })
    deductions += value
  }

  const statutory = input.statutory ?? true
  const pf = statutory && (input.applyPf ?? true) ? employeePf(basic) : 0
  const esi = statutory && (input.applyEsi ?? true) ? employeeEsi(gross) : 0
  const pt = statutory && (input.applyPt ?? true) ? professionalTax(gross) : 0
  const tds = statutory && (input.applyTds ?? true) ? monthlyTds(taxable * 12) : 0

  addDeduction("PF", "Provident fund (employee)", pf, `12% of ₹${Math.min(basic, PF_WAGE_CEILING)}`)
  addDeduction("ESI", "ESI (employee)", esi, gross <= ESI_WAGE_CEILING ? "0.75% of gross" : "above ceiling")
  addDeduction("PT", "Professional tax", pt, "State slab")
  addDeduction("TDS", "Income tax (TDS)", tds, "New regime, monthly")

  for (const line of otherDeductions) {
    addDeduction(line.code, line.name, line.amount * factor)
  }

  for (const line of employerLines) {
    result.push({
      kind: "EMPLOYER",
      code: line.code,
      name: line.name,
      amount: round2(line.amount * factor),
    })
  }

  const employerPfAmount = statutory
    ? employerPf(basic) + (employerLines.find((l) => l.code.toUpperCase() === "EPF")?.amount ?? 0)
    : 0
  if (employerPfAmount > 0) {
    result.push({
      kind: "EMPLOYER",
      code: "EPF-ER",
      name: "Employer PF",
      amount: round2(employerPfAmount),
      note: "Cost to the hospital, not deducted from pay",
    })
  }

  gross = round2(gross)
  deductions = round2(deductions)

  return {
    lines: result,
    grossEarnings: gross,
    totalDeductions: deductions,
    netPay: round2(Math.max(0, gross - deductions)),
    employerPf: round2(employerPfAmount),
    employerEsi: statutory ? employerEsi(gross) : 0,
    basic,
    taxableGross: round2(taxable),
    payableDays: round2(payableDays),
    lopDays: round2(daysInMonth - payableDays),
  }
}

/** What a structure costs the hospital per month, employer contributions included. */
export function structureMonthlyCost(lines: readonly StructureLineInput[]): {
  gross: Money
  employer: Money
  ctc: Money
} {
  const gross = round2(sum(lines.filter((l) => l.kind === "EARNING").map((l) => l.amount)))
  const explicitEmployer = sum(lines.filter((l) => l.kind === "EMPLOYER").map((l) => l.amount))
  const basicLine =
    lines.find((l) => l.kind === "EARNING" && l.code.toUpperCase() === "BASIC") ??
    lines.find((l) => l.kind === "EARNING")
  const employer = round2(employerPf(basicLine?.amount ?? 0) + employerEsi(gross) + explicitEmployer)
  return { gross, employer, ctc: round2(gross + employer) }
}

// ─── Run totals ──────────────────────────────────────────────────────────────

export interface PayslipTotalsLike {
  grossEarnings: Money
  totalDeductions: Money
  netPay: Money
  employerPf?: Money
  daysLop?: number
}

export function runTotals(payslips: readonly PayslipTotalsLike[]) {
  return {
    employeeCount: payslips.length,
    totalGross: round2(sum(payslips.map((row) => row.grossEarnings))),
    totalDeductions: round2(sum(payslips.map((row) => row.totalDeductions))),
    totalNet: round2(sum(payslips.map((row) => row.netPay))),
    totalEmployerPf: round2(sum(payslips.map((row) => row.employerPf ?? 0))),
    totalLopDays: round2(sum(payslips.map((row) => row.daysLop ?? 0))),
  }
}

// ─── Leave ───────────────────────────────────────────────────────────────────

export interface LeaveBalanceLike {
  entitled: number
  carriedForward: number
  adjusted: number
  used: number
}

export function leaveAvailable(balance: LeaveBalanceLike): number {
  return round2(
    balance.entitled + balance.carriedForward + balance.adjusted - balance.used
  )
}

/** True when the request fits inside what the employee has left. */
export function leaveFits(balance: LeaveBalanceLike, days: number): boolean {
  return days > 0 && leaveAvailable(balance) + 1e-9 >= days
}

/** The overlap (in days) between two inclusive ISO ranges, or 0. */
export function rangeOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): number {
  const start = aStart > bStart ? aStart : bStart
  const end = aEnd < bEnd ? aEnd : bEnd
  if (start > end) return 0
  return eachDay(start, end).length
}

// ─── Roster ──────────────────────────────────────────────────────────────────

/** Shift minutes, wrapping a night shift that crosses midnight. */
export function shiftMinutes(startMinute: number, endMinute: number): number {
  const span = endMinute - startMinute
  return span > 0 ? span : span + 24 * 60
}

/** How late a punch-in is against the shift plus its grace period. */
export function lateMinutes(
  shiftStartMinute: number,
  checkInMinute: number,
  graceMinutes = 10
): number {
  return Math.max(0, checkInMinute - shiftStartMinute - Math.max(0, graceMinutes))
}

/** Worked minutes from two timestamps, clamped at zero. */
export function workedMinutes(checkIn: Date | null, checkOut: Date | null): number {
  if (!checkIn || !checkOut) return 0
  return Math.max(0, Math.floor((checkOut.getTime() - checkIn.getTime()) / 60_000))
}

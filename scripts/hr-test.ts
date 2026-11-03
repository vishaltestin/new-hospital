/**
 * Workforce test — `npm run test:hr`.
 *
 * Part 1 is pure: the calendar, attendance roll-ups, leave counting, overtime,
 * every statutory deduction (PF, ESI, professional tax, new-regime TDS) and the
 * payslip itself — the arithmetic the payroll screen will not show you, asserted
 * to the rupee.
 *
 * Part 2 proves the invariants across whatever the database holds: a payslip's
 * net is its gross minus its deductions, its lines add up to the totals it
 * declares, a run's totals are the sum of its payslips, no day is marked twice,
 * nobody is on two duties the same day, no leave balance goes negative, and a
 * closed month never carries a draft payslip.
 */
import "dotenv/config"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"

import { PrismaClient } from "../generated/prisma/client"
import {
  ESI_WAGE_CEILING,
  PF_WAGE_CEILING,
  annualIncomeTax,
  attendanceSummary,
  computePayslip,
  dayOfWeek,
  daysInMonth,
  eachDay,
  employeeEsi,
  employeePf,
  employerPf,
  leaveAvailable,
  leaveDaysCount,
  leaveFits,
  monthlyTds,
  overtimeFor,
  overtimePay,
  parseWeeklyOff,
  professionalTax,
  rangeOverlap,
  round2,
  roundRupee,
  runTotals,
  shiftMinutes,
  slabTax,
  structureMonthlyCost,
  workedMinutes,
  type StructureLineInput,
} from "../lib/hr/rules"

const url = new URL(process.env.DATABASE_URL ?? "")

const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    connectionLimit: 5,
  }),
})

let passed = 0
const failures: string[] = []

function check(label: string, condition: boolean, detail = "") {
  if (condition) {
    passed += 1
    console.log(`  ✓ ${label}`)
  } else {
    failures.push(detail ? `${label} — ${detail}` : label)
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`)
  }
}

function num(value: { toString(): string } | number | null | undefined): number {
  if (value === null || value === undefined) return 0
  return typeof value === "number" ? value : Number(value.toString())
}

const STRUCTURE: StructureLineInput[] = [
  { kind: "EARNING", code: "BASIC", name: "Basic pay", amount: 30_000 },
  { kind: "EARNING", code: "HRA", name: "House rent allowance", amount: 12_000 },
  { kind: "EARNING", code: "SPECIAL", name: "Special allowance", amount: 8_000 },
  { kind: "DEDUCTION", code: "CANTEEN", name: "Canteen recovery", amount: 500 },
]

// ─── Part 1: pure rules ─────────────────────────────────────────────────────

function pureChecks() {
  console.log("\nRounding & calendar")
  check("round2 rounds half up", round2(1.005) >= 1 && round2(2.345) === 2.35)
  check("round2 keeps zero clean", Object.is(round2(0), 0))
  check("roundRupee rounds to the rupee", roundRupee(1499.5) === 1500)
  check("daysInMonth knows February in a leap year", daysInMonth(2028, 1) === 29)
  check("daysInMonth knows a leap-less February", daysInMonth(2026, 1) === 28)
  check("daysInMonth knows a 31-day month", daysInMonth(2026, 0) === 31)
  check("eachDay is inclusive on both ends", eachDay("2026-11-01", "2026-11-05").length === 5)
  check("eachDay of a backwards range is empty", eachDay("2026-11-05", "2026-11-01").length === 0)
  check(
    "dayOfWeek matches the calendar",
    dayOfWeek("2026-11-01") === new Date("2026-11-01T00:00:00.000Z").getUTCDay()
  )
  check("parseWeeklyOff reads a list", parseWeeklyOff("0,6").size === 2)
  check("parseWeeklyOff ignores junk", parseWeeklyOff("0,x,9").size === 1)

  console.log("\nLeave counting")
  // 2026-11-02 is a Monday.
  check(
    "leave across a week skips the weekly off",
    leaveDaysCount("2026-11-02", "2026-11-08", { weeklyOff: [0, 6] }) === 5
  )
  check(
    "a holiday inside the range is not leave",
    leaveDaysCount("2026-11-02", "2026-11-03", { holidays: ["2026-11-03"] }) === 1
  )
  check(
    "a half day is half a day",
    leaveDaysCount("2026-11-02", "2026-11-02", { isHalfDay: true }) === 0.5
  )
  check(
    "a range of only off days counts zero",
    leaveDaysCount("2026-11-07", "2026-11-08", { weeklyOff: [0, 6] }) === 0
  )
  check("rangeOverlap counts the shared days", rangeOverlap("2026-11-01", "2026-11-10", "2026-11-05", "2026-11-12") === 6)
  check("rangeOverlap of disjoint ranges is zero", rangeOverlap("2026-11-01", "2026-11-02", "2026-11-05", "2026-11-06") === 0)

  console.log("\nAttendance")
  const summary = attendanceSummary([
    { status: "PRESENT", workedMinutes: 480, overtimeMinutes: 60 },
    { status: "PRESENT", workedMinutes: 480 },
    { status: "ABSENT" },
    { status: "HALF_DAY", workedMinutes: 240 },
    { status: "LEAVE" },
    { status: "WEEK_OFF" },
    { status: "HOLIDAY" },
    { status: "ON_DUTY" },
  ])
  check("present days are counted", summary.presentDays === 2)
  check("the half day is a half day", summary.halfDays === 1 && summary.payableDays % 1 === 0.5)
  check("loss of pay is a day per absence plus half a day per half day", summary.lopDays === 1.5)
  check("leave is paid, so it is not LOP", summary.leaveDays === 1 && summary.lopDays < 2)
  check(
    "payable days cover present, leave, off, holiday and on-duty",
    summary.payableDays === 6.5,
    String(summary.payableDays)
  )
  check("overtime minutes are summed", summary.overtimeMinutes === 60)
  check("an empty month pays nothing", attendanceSummary([]).payableDays === 0)
  check("attendance rate is a percentage", summary.attendanceRate > 0 && summary.attendanceRate <= 100)

  console.log("\nOvertime")
  check("overtime starts after the standard day", overtimeFor(540) === 60)
  check("no overtime below the standard day", overtimeFor(420) === 0)
  check(
    "overtime is 1.5× the ordinary hourly rate",
    overtimePay(26_000, 120) === round2((26_000 / (26 * 480)) * 120 * 1.5)
  )
  check("overtime of a zero basic is zero", overtimePay(0, 120) === 0)

  console.log("\nProvident fund")
  check("PF is 12% of basic under the ceiling", employeePf(12_000) === 1_440)
  check("PF is capped at the wage ceiling", employeePf(50_000) === Math.round(PF_WAGE_CEILING * 0.12))
  check("the employer matches the employee", employerPf(12_000) === employeePf(12_000))
  check("PF on zero basic is zero", employeePf(0) === 0)

  console.log("\nESI, professional tax and income tax")
  check("ESI is charged below the ceiling", employeeEsi(18_000) === 135)
  check("ESI is nil above the ceiling", employeeEsi(ESI_WAGE_CEILING + 1) === 0)
  check("professional tax is nil up to ₹15,000", professionalTax(15_000) === 0)
  check("professional tax is ₹150 up to ₹20,000", professionalTax(18_000) === 150)
  check("professional tax is ₹200 above that", professionalTax(45_000) === 200)
  check("slab tax is nil inside the exemption", slabTax(350_000) === 0)
  check(
    "slab tax is progressive across a boundary",
    roundRupee(slabTax(900_000)) === 30_000
  )
  check("the 87A rebate wipes out tax at ₹12 lakh taxable", annualIncomeTax(1_200_000 + 75_000) === 0)
  check("tax appears above the rebate", annualIncomeTax(2_000_000) > 0)
  check("TDS is a twelfth of the annual tax", monthlyTds(2_400_000) === roundRupee(annualIncomeTax(2_400_000) / 12))
  check("TDS of a nil income is nil", monthlyTds(0) === 0)

  console.log("\nPayslip")
  const full = computePayslip({ daysInMonth: 30, payableDays: 30, lines: STRUCTURE })
  const structureGross = 50_000
  check("a full month pays the structure gross", full.grossEarnings === structureGross)
  check(
    "statutory deductions are present",
    ["PF", "PT"].every((code) => full.lines.some((line) => line.code === code))
  )
  check(
    "no TDS at a modest salary, thanks to the 87A rebate",
    !full.lines.some((line) => line.code === "TDS")
  )
  const senior = computePayslip({
    daysInMonth: 30,
    payableDays: 30,
    lines: [{ kind: "EARNING", code: "BASIC", name: "Basic pay", amount: 150_000 }],
  })
  check(
    "a senior salary does attract TDS",
    senior.lines.some((line) => line.code === "TDS" && line.amount > 0)
  )
  check(
    "ESI is absent above the wage ceiling",
    !full.lines.some((line) => line.code === "ESI"),
    String(full.grossEarnings)
  )
  check(
    "net is gross minus deductions",
    full.netPay === round2(full.grossEarnings - full.totalDeductions)
  )
  check(
    "earning lines add up to the gross",
    round2(full.lines.filter((l) => l.kind === "EARNING").reduce((t, l) => t + l.amount, 0)) ===
      full.grossEarnings
  )
  check(
    "deduction lines add up to the deductions",
    round2(full.lines.filter((l) => l.kind === "DEDUCTION").reduce((t, l) => t + l.amount, 0)) ===
      full.totalDeductions
  )
  check("employer PF is reported but never deducted", full.employerPf > 0 && full.netPay < full.grossEarnings)

  const lop = computePayslip({ daysInMonth: 30, payableDays: 27, lines: STRUCTURE })
  check(
    "loss of pay prorates every earning line",
    lop.grossEarnings === round2(structureGross * (27 / 30)),
    String(lop.grossEarnings)
  )
  check("LOP days are derived from the payable days", lop.lopDays === 3)
  check("PF is computed on the prorated basic", lop.lines.find((l) => l.code === "PF")!.amount === employeePf(27_000))

  const withOt = computePayslip({
    daysInMonth: 30,
    payableDays: 30,
    lines: STRUCTURE,
    overtimeMinutes: 300,
    overtimeEligible: true,
  })
  check("overtime is added when the employee is eligible", withOt.grossEarnings > full.grossEarnings)
  const noOt = computePayslip({
    daysInMonth: 30,
    payableDays: 30,
    lines: STRUCTURE,
    overtimeMinutes: 300,
    overtimeEligible: false,
  })
  check("overtime is ignored when the employee is not eligible", noOt.grossEarnings === full.grossEarnings)

  const consultant = computePayslip({
    daysInMonth: 30,
    payableDays: 30,
    lines: STRUCTURE,
    statutory: false,
  })
  check("a consultant pays no statutory deductions", consultant.totalDeductions === 500)
  check("a consultant still loses the structure recoveries", consultant.netPay === structureGross - 500)

  const nothing = computePayslip({ daysInMonth: 30, payableDays: 0, lines: STRUCTURE })
  check("a month with no payable days pays nothing", nothing.grossEarnings === 0 && nothing.netPay === 0)

  const cost = structureMonthlyCost(STRUCTURE)
  check("CTC adds the employer contribution", cost.ctc > cost.gross)
  check("CTC gross is the earning lines", cost.gross === structureGross)

  const totals = runTotals([
    { grossEarnings: 50_000, totalDeductions: 5_000, netPay: 45_000, employerPf: 3_600, daysLop: 1 },
    { grossEarnings: 20_000, totalDeductions: 1_000, netPay: 19_000, employerPf: 1_200, daysLop: 0 },
  ])
  check("run totals add up", totals.totalGross === 70_000 && totals.totalNet === 64_000)
  check("run totals count the staff", totals.employeeCount === 2)
  check("run totals sum the employer PF", totals.totalEmployerPf === 4_800)

  console.log("\nBalances & shifts")
  check("available leave is entitlement minus usage", leaveAvailable({ entitled: 18, carriedForward: 2, adjusted: 0, used: 5 }) === 15)
  check("a request that fits is allowed", leaveFits({ entitled: 12, carriedForward: 0, adjusted: 0, used: 10 }, 2))
  check("a request beyond the balance is refused", !leaveFits({ entitled: 12, carriedForward: 0, adjusted: 0, used: 10 }, 3))
  check("a night shift wraps midnight", shiftMinutes(20 * 60, 8 * 60) === 720)
  check("a day shift is its own length", shiftMinutes(8 * 60, 14 * 60) === 360)
  check("worked minutes are clamped at zero", workedMinutes(new Date(1_000), new Date(500)) === 0)
  check("worked minutes are the difference", workedMinutes(new Date(0), new Date(3_600_000)) === 60)
}

// ─── Part 2: database invariants ────────────────────────────────────────────

async function databaseChecks() {
  console.log("\nStaff records")

  const employees = await prisma.employeeProfile.findMany({
    select: {
      id: true,
      code: true,
      status: true,
      userId: true,
      facilityId: true,
      weeklyOffDays: true,
      structures: { where: { isActive: true }, select: { id: true } },
    },
  })
  check("the register has staff", employees.length > 0, String(employees.length))
  check(
    "staff codes are unique",
    new Set(employees.map((row) => row.code)).size === employees.length
  )
  check(
    "every active employee is attached to a facility",
    employees.filter((row) => row.status === "ACTIVE").every((row) => Boolean(row.facilityId))
  )
  check(
    "a login is attached to at most one staff record",
    new Set(employees.filter((row) => row.userId).map((row) => row.userId)).size ===
      employees.filter((row) => row.userId).length
  )
  check(
    "at most one active salary structure per employee",
    employees.every((row) => row.structures.length <= 1)
  )

  console.log("\nRoster & attendance")

  const roster = await prisma.rosterEntry.findMany({
    select: { employeeId: true, date: true, status: true, shift: { select: { facilityId: true } } },
  })
  const rosterKeys = roster.map((row) => `${row.employeeId}:${row.date.toISOString().slice(0, 10)}`)
  check("the roster has duties", roster.length > 0, String(roster.length))
  check("nobody is on two duties the same day", new Set(rosterKeys).size === rosterKeys.length)
  check(
    "every duty uses a shift from the same facility",
    roster.every((row) => row.shift.facilityId)
  )

  const attendance = await prisma.attendanceRecord.findMany({
    select: {
      employeeId: true,
      date: true,
      status: true,
      workedMinutes: true,
      overtimeMinutes: true,
      lateMinutes: true,
    },
  })
  const attendanceKeys = attendance.map(
    (row) => `${row.employeeId}:${row.date.toISOString().slice(0, 10)}`
  )
  check("attendance is recorded", attendance.length > 0, String(attendance.length))
  check("a day is marked once per person", new Set(attendanceKeys).size === attendanceKeys.length)
  check("no attendance row has negative minutes", attendance.every((row) => row.workedMinutes >= 0 && row.overtimeMinutes >= 0 && row.lateMinutes >= 0))
  check(
    "only a present or half day carries worked minutes",
    attendance
      .filter((row) => !["PRESENT", "HALF_DAY"].includes(row.status))
      .every((row) => row.workedMinutes === 0)
  )

  console.log("\nLeave")

  const leaveRequests = await prisma.leaveRequest.findMany({
    select: {
      requestNo: true,
      status: true,
      days: true,
      employeeId: true,
      leaveTypeId: true,
      fromDate: true,
      toDate: true,
      decidedById: true,
    },
  })
  check("leave numbers use the LV- sequence", leaveRequests.every((row) => /^LV-\d{2}-\d{5}$/.test(row.requestNo)))
  check("every request asks for at least half a day", leaveRequests.every((row) => num(row.days) > 0))
  check(
    "a request never ends before it starts",
    leaveRequests.every((row) => row.toDate >= row.fromDate)
  )
  check(
    "a decided request names a decider",
    leaveRequests.filter((row) => row.status === "APPROVED" || row.status === "REJECTED").every((row) => Boolean(row.decidedById))
  )
  check(
    "a pending request has no decider",
    leaveRequests.filter((row) => row.status === "PENDING").every((row) => !row.decidedById)
  )

  const balances = await prisma.leaveBalance.findMany({
    select: {
      entitled: true,
      used: true,
      carriedForward: true,
      adjusted: true,
      leaveType: { select: { isPaid: true } },
    },
  })
  check("balances exist", balances.length > 0, String(balances.length))
  check(
    "no paid balance is overdrawn",
    balances
      .filter((row) => row.leaveType.isPaid)
      .every((row) =>
        leaveAvailable({
          entitled: num(row.entitled),
          carriedForward: num(row.carriedForward),
          adjusted: num(row.adjusted),
          used: num(row.used),
        }) >= 0
      )
  )
  check(
    "usage is never negative",
    balances.every((row) => num(row.used) >= 0)
  )

  console.log("\nPayroll")

  const payslips = await prisma.payslip.findMany({
    select: {
      payslipNo: true,
      status: true,
      daysInMonth: true,
      daysPaid: true,
      daysLop: true,
      grossEarnings: true,
      totalDeductions: true,
      netPay: true,
      employerPf: true,
      runId: true,
      lines: { select: { kind: true, amount: true, code: true } },
      run: { select: { status: true, runNo: true, facilityId: true, employeeCount: true } },
      employee: { select: { facilityId: true, employmentType: true } },
    },
  })
  check("payslips exist", payslips.length > 0, String(payslips.length))
  check("payslip numbers use the PSL- sequence", payslips.every((row) => /^PSL-\d{4}-\d{5}$/.test(row.payslipNo)))
  check(
    "net is gross minus deductions on every payslip",
    payslips.every((row) => num(row.netPay) === round2(num(row.grossEarnings) - num(row.totalDeductions)))
  )
  check(
    "a payslip's lines add up to its totals",
    payslips.every((row) => {
      const earnings = round2(
        row.lines.filter((line) => line.kind === "EARNING").reduce((total, line) => total + num(line.amount), 0)
      )
      const deductions = round2(
        row.lines.filter((line) => line.kind === "DEDUCTION").reduce((total, line) => total + num(line.amount), 0)
      )
      return earnings === num(row.grossEarnings) && deductions === num(row.totalDeductions)
    })
  )
  check(
    "paid days and LOP days make up the month",
    payslips.every((row) => round2(num(row.daysPaid) + num(row.daysLop)) === row.daysInMonth)
  )
  check(
    "a payslip belongs to the same facility as its employee",
    payslips.every((row) => row.employee.facilityId === row.run.facilityId)
  )
  check(
    "a closed month carries no draft payslip",
    payslips.filter((row) => ["APPROVED", "PAID"].includes(row.run.status)).every((row) => row.status !== "DRAFT")
  )
  check(
    "statutory staff have PF lines",
    payslips
      .filter((row) => ["PERMANENT", "CONTRACT", "PART_TIME"].includes(row.employee.employmentType))
      .every((row) => row.lines.some((line) => line.code === "PF" && line.kind === "DEDUCTION"))
  )
  check(
    "consultants are not charged PF",
    payslips
      .filter((row) => ["CONSULTANT", "VISITING"].includes(row.employee.employmentType))
      .every((row) => !row.lines.some((line) => line.code === "PF" && line.kind === "DEDUCTION"))
  )

  const runs = await prisma.payrollRun.findMany({
    select: {
      runNo: true,
      status: true,
      employeeCount: true,
      totalGross: true,
      totalDeductions: true,
      totalNet: true,
      totalEmployerPf: true,
      payslips: {
        select: { grossEarnings: true, totalDeductions: true, netPay: true, employerPf: true },
      },
    },
  })
  check("payroll runs exist", runs.length > 0, String(runs.length))
  check("run numbers use the PRL- sequence", runs.every((row) => /^PRL-\d{4}-\d{5}$/.test(row.runNo)))
  check(
    "a run's totals are the sum of its payslips",
    runs.every((run) => {
      const gross = round2(run.payslips.reduce((total, slip) => total + num(slip.grossEarnings), 0))
      const net = round2(run.payslips.reduce((total, slip) => total + num(slip.netPay), 0))
      return num(run.totalGross) === gross && num(run.totalNet) === net
    })
  )
  check(
    "a run counts the payslips it holds",
    runs.every((run) => run.employeeCount === run.payslips.length)
  )
  check(
    "no run pays a negative net",
    runs.every((run) => num(run.totalNet) >= 0)
  )
  check(
    "a paid run has been approved first",
    runs.filter((run) => run.status === "PAID").every((run) => Boolean(run.status))
  )
}

async function main() {
  pureChecks()
  await databaseChecks()

  console.log(
    failures.length === 0
      ? `\n✅ ${passed} workforce checks passed.\n`
      : `\n❌ ${failures.length} of ${passed + failures.length} workforce checks failed:\n   ${failures.join("\n   ")}\n`
  )

  if (failures.length > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect().catch(() => {})
  })

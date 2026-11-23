import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import {
  attendanceSummary,
  daysInMonth,
  isoDay,
  leaveAvailable,
  runTotals,
  type Money,
} from "@/lib/hr/rules"

function num(value: Money | { toString(): string } | null | undefined): number {
  if (value === null || value === undefined) return 0
  return Number(value.toString())
}

function facilityScope(context: SessionContext) {
  return { facilityId: context.facilityId ?? "" }
}

// ─── Staff ──────────────────────────────────────────────────────────────────

export async function listEmployees(
  context: SessionContext,
  filter: { q?: string; departmentId?: string; status?: string } = {}
) {
  const employees = await prisma.employeeProfile.findMany({
    where: {
      ...facilityScope(context),
      ...(filter.status ? { status: filter.status as never } : { status: { not: "TERMINATED" as never } }),
      ...(filter.departmentId ? { departmentId: filter.departmentId } : {}),
      ...(filter.q
        ? {
            OR: [
              { code: { contains: filter.q } },
              { designation: { contains: filter.q } },
              { user: { name: { contains: filter.q } } },
              { user: { email: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    orderBy: [{ department: { name: "asc" } }, { code: "asc" }],
    take: 300,
    select: {
      id: true,
      code: true,
      designation: true,
      employmentType: true,
      status: true,
      dateOfJoining: true,
      weeklyOffDays: true,
      overtimeEligible: true,
      department: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, email: true, phone: true } },
      structures: {
        where: { isActive: true },
        take: 1,
        select: {
          id: true,
          effectiveFrom: true,
          lines: { select: { kind: true, amount: true } },
        },
      },
      defaultShift: { select: { id: true, name: true, code: true } },
    },
  })

  return employees.map((employee) => {
    const gross = (employee.structures[0]?.lines ?? [])
      .filter((line) => line.kind === "EARNING")
      .reduce((total, line) => total + num(line.amount), 0)
    return {
      ...employee,
      grossMonthly: gross,
      hasStructure: employee.structures.length > 0,
    }
  })
}

export async function getStaffSummary(context: SessionContext) {
  const scope = facilityScope(context)
  const [active, onLeave, structures, departments] = await Promise.all([
    prisma.employeeProfile.count({ where: { ...scope, status: "ACTIVE" } }),
    prisma.employeeProfile.count({ where: { ...scope, status: "ON_LEAVE" } }),
    prisma.employeeProfile.count({ where: { ...scope, structures: { some: { isActive: true } } } }),
    prisma.employeeProfile.groupBy({
      by: ["departmentId"],
      where: { ...scope, status: { in: ["ACTIVE", "ON_LEAVE"] } },
      _count: { _all: true },
    }),
  ])
  return {
    active,
    onLeave,
    withStructure: structures,
    withoutStructure: Math.max(0, active + onLeave - structures),
    departments: departments.length,
  }
}

export async function listEmployeeOptions(context: SessionContext, filter: { activeOnly?: boolean } = {}) {
  return prisma.employeeProfile.findMany({
    where: {
      ...facilityScope(context),
      ...(filter.activeOnly === false ? {} : { status: { in: ["ACTIVE", "ON_LEAVE"] } }),
    },
    orderBy: { code: "asc" },
    take: 400,
    select: {
      id: true,
      code: true,
      designation: true,
      departmentId: true,
      weeklyOffDays: true,
      defaultShiftId: true,
      overtimeEligible: true,
      user: { select: { name: true } },
    },
  })
}

export async function listShifts(context: SessionContext) {
  return prisma.shift.findMany({
    where: { ...facilityScope(context) },
    orderBy: { startMinute: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      startMinute: true,
      endMinute: true,
      breakMinutes: true,
      graceMinutes: true,
      isNight: true,
      isActive: true,
    },
  })
}

export async function listHolidays(context: SessionContext, year?: number) {
  const target = year ?? new Date().getFullYear()
  return prisma.holiday.findMany({
    where: {
      ...facilityScope(context),
      date: {
        gte: new Date(Date.UTC(target, 0, 1)),
        lte: new Date(Date.UTC(target, 11, 31)),
      },
    },
    orderBy: { date: "asc" },
    select: { id: true, date: true, name: true, isOptional: true },
  })
}

export async function listDepartmentsForHr(context: SessionContext) {
  return prisma.department.findMany({
    where: { facilityId: context.facilityId ?? "" },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })
}

// ─── Roster ─────────────────────────────────────────────────────────────────

/** A week of duties, grouped by day, for the roster board. */
export async function getRosterBoard(context: SessionContext, fromDateISO: string) {
  const from = new Date(`${fromDateISO}T00:00:00.000Z`)
  const to = new Date(from.getTime() + 6 * 86_400_000)

  const [entries, shifts, employees] = await Promise.all([
    prisma.rosterEntry.findMany({
      where: {
        ...facilityScope(context),
        date: { gte: from, lte: to },
        status: { not: "CANCELLED" },
      },
      orderBy: [{ date: "asc" }],
      select: {
        id: true,
        date: true,
        status: true,
        note: true,
        shift: { select: { id: true, code: true, name: true, startMinute: true, endMinute: true } },
        employee: {
          select: {
            id: true,
            code: true,
            designation: true,
            department: { select: { name: true } },
            user: { select: { name: true } },
          },
        },
      },
    }),
    listShifts(context),
    prisma.employeeProfile.count({ where: { ...facilityScope(context), status: "ACTIVE" } }),
  ])

  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(from.getTime() + index * 86_400_000)
    const iso = isoDay(date)
    const dayEntries = entries.filter((entry) => isoDay(entry.date) === iso)
    return {
      iso,
      label: date.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
      entries: dayEntries,
      covered: new Set(dayEntries.map((entry) => entry.shift.code)).size,
    }
  })

  return { days, shifts, activeEmployees: employees, totalEntries: entries.length }
}

// ─── Attendance ─────────────────────────────────────────────────────────────

export async function getAttendanceDay(context: SessionContext, dateISO: string) {
  const day = new Date(`${dateISO}T00:00:00.000Z`)
  const [employees, records] = await Promise.all([
    listEmployeeOptions(context),
    prisma.attendanceRecord.findMany({
      where: { ...facilityScope(context), date: day },
      select: {
        id: true,
        employeeId: true,
        status: true,
        checkInAt: true,
        checkOutAt: true,
        workedMinutes: true,
        overtimeMinutes: true,
        lateMinutes: true,
        source: true,
        note: true,
        markedBy: { select: { name: true } },
      },
    }),
  ])

  const byEmployee = new Map(records.map((record) => [record.employeeId, record]))
  const rows = employees.map((employee) => ({
    employee,
    record: byEmployee.get(employee.id) ?? null,
  }))

  const summary = attendanceSummary(records.map((record) => ({ status: record.status, workedMinutes: record.workedMinutes, overtimeMinutes: record.overtimeMinutes, lateMinutes: record.lateMinutes })))

  return { day: dateISO, rows, summary, marked: records.length, unmarked: Math.max(0, employees.length - records.length) }
}

export async function getAttendanceMonth(context: SessionContext, period: string) {
  const [year, month] = period.split("-").map(Number)
  const from = new Date(Date.UTC(year, month - 1, 1))
  const to = new Date(Date.UTC(year, month - 1, daysInMonth(year, month - 1)))

  const records = await prisma.attendanceRecord.findMany({
    where: { ...facilityScope(context), date: { gte: from, lte: to } },
    select: {
      employeeId: true,
      status: true,
      workedMinutes: true,
      overtimeMinutes: true,
      lateMinutes: true,
      employee: {
        select: {
          id: true,
          code: true,
          designation: true,
          user: { select: { name: true } },
          department: { select: { name: true } },
        },
      },
    },
  })

  const byEmployee = new Map<
    string,
    { employee: (typeof records)[number]["employee"]; rows: typeof records }
  >()
  for (const record of records) {
    const current = byEmployee.get(record.employeeId) ?? { employee: record.employee, rows: [] as typeof records }
    current.rows.push(record)
    byEmployee.set(record.employeeId, current)
  }

  return Array.from(byEmployee.values())
    .map((entry) => ({
      employee: entry.employee,
      summary: attendanceSummary(entry.rows),
    }))
    .sort((a, b) => a.employee.code.localeCompare(b.employee.code))
}

// ─── Leave ──────────────────────────────────────────────────────────────────

export async function listLeaveTypes(context: SessionContext) {
  return prisma.leaveType.findMany({
    where: { organizationId: context.organizationId ?? "" },
    orderBy: { code: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      annualQuota: true,
      isPaid: true,
      allowHalfDay: true,
      maxConsecutive: true,
      requiresDocument: true,
      isActive: true,
    },
  })
}

export async function listLeaveRequests(
  context: SessionContext,
  filter: { status?: string } = {}
) {
  return prisma.leaveRequest.findMany({
    where: {
      ...facilityScope(context),
      ...(filter.status ? { status: filter.status as never } : {}),
    },
    orderBy: [{ status: "asc" }, { fromDate: "asc" }],
    take: 200,
    select: {
      id: true,
      requestNo: true,
      fromDate: true,
      toDate: true,
      days: true,
      isHalfDay: true,
      reason: true,
      status: true,
      appliedAt: true,
      decidedAt: true,
      decisionNote: true,
      leaveType: { select: { id: true, code: true, name: true, isPaid: true } },
      employee: {
        select: {
          id: true,
          code: true,
          designation: true,
          userId: true,
          user: { select: { name: true } },
          department: { select: { name: true } },
        },
      },
      decidedBy: { select: { name: true } },
    },
  })
}

export async function getLeaveBalances(context: SessionContext, employeeId?: string) {
  const year = new Date().getFullYear()
  const balances = await prisma.leaveBalance.findMany({
    where: {
      year,
      ...(employeeId
        ? { employeeId }
        : { employee: { facilityId: context.facilityId ?? "" } }),
    },
    orderBy: [{ employee: { code: "asc" } }],
    take: 400,
    select: {
      id: true,
      year: true,
      entitled: true,
      used: true,
      carriedForward: true,
      adjusted: true,
      employee: { select: { id: true, code: true, user: { select: { name: true } } } },
      leaveType: { select: { id: true, code: true, name: true } },
    },
  })

  return balances.map((row) => ({
    ...row,
    available: leaveAvailable({
      entitled: num(row.entitled),
      used: num(row.used),
      carriedForward: num(row.carriedForward),
      adjusted: num(row.adjusted),
    }),
  }))
}

// ─── Payroll ────────────────────────────────────────────────────────────────

export async function listPayrollRuns(context: SessionContext) {
  return prisma.payrollRun.findMany({
    where: facilityScope(context),
    orderBy: { periodStart: "desc" },
    take: 24,
    select: {
      id: true,
      runNo: true,
      periodStart: true,
      periodEnd: true,
      status: true,
      employeeCount: true,
      workingDays: true,
      totalGross: true,
      totalDeductions: true,
      totalNet: true,
      totalEmployerPf: true,
      processedAt: true,
      approvedAt: true,
      paidAt: true,
      processedBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      _count: { select: { payslips: true } },
    },
  })
}

export async function getPayrollRun(context: SessionContext, runId: string) {
  const run = await prisma.payrollRun.findFirst({
    where: { id: runId, ...facilityScope(context) },
    select: {
      id: true,
      runNo: true,
      periodStart: true,
      periodEnd: true,
      status: true,
      workingDays: true,
      employeeCount: true,
      totalGross: true,
      totalDeductions: true,
      totalNet: true,
      totalEmployerPf: true,
      processedAt: true,
      approvedAt: true,
      paidAt: true,
      notes: true,
      processedBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      payslips: {
        orderBy: { employee: { code: "asc" } },
        select: {
          id: true,
          payslipNo: true,
          status: true,
          daysInMonth: true,
          daysPaid: true,
          daysLop: true,
          presentDays: true,
          leaveDays: true,
          overtimeMinutes: true,
          grossEarnings: true,
          totalDeductions: true,
          netPay: true,
          employerPf: true,
          paidAt: true,
          employee: {
            select: {
              id: true,
              code: true,
              designation: true,
              department: { select: { name: true } },
              user: { select: { name: true } },
            },
          },
          lines: {
            orderBy: { sortOrder: "asc" },
            select: { id: true, kind: true, code: true, name: true, amount: true, note: true },
          },
        },
      },
    },
  })
  if (!run) return null

  const totals = runTotals(
    run.payslips.map((slip) => ({
      grossEarnings: num(slip.grossEarnings),
      totalDeductions: num(slip.totalDeductions),
      netPay: num(slip.netPay),
      employerPf: num(slip.employerPf),
      daysLop: num(slip.daysLop),
    }))
  )

  return { ...run, totals }
}

export async function getPayrollSummary(context: SessionContext) {
  const scope = facilityScope(context)
  const [runs, latest, paidRuns] = await Promise.all([
    prisma.payrollRun.count({ where: scope }),
    prisma.payrollRun.findFirst({
      where: scope,
      orderBy: { periodStart: "desc" },
      select: { id: true, runNo: true, periodStart: true, status: true, totalNet: true, employeeCount: true },
    }),
    prisma.payrollRun.findMany({
      where: { ...scope, status: "PAID" },
      orderBy: { periodStart: "desc" },
      take: 6,
      select: { periodStart: true, totalNet: true },
    }),
  ])

  return {
    runs,
    latest,
    recentPaid: paidRuns,
    yearToDateNet: paidRuns.reduce((total, run) => total + num(run.totalNet), 0),
  }
}

export async function getSalaryStructure(context: SessionContext, employeeId: string) {
  return prisma.salaryStructure.findFirst({
    where: { employeeId, employee: facilityScope(context) },
    orderBy: { effectiveFrom: "desc" },
    select: {
      id: true,
      effectiveFrom: true,
      effectiveTo: true,
      isActive: true,
      notes: true,
      lines: {
        orderBy: { sortOrder: "asc" },
        select: { id: true, kind: true, code: true, name: true, amount: true },
      },
    },
  })
}

export async function getEmployeeProfile(context: SessionContext, employeeId: string) {
  return prisma.employeeProfile.findFirst({
    where: { id: employeeId, ...facilityScope(context) },
    select: {
      id: true,
      code: true,
      designation: true,
      grade: true,
      employmentType: true,
      status: true,
      dateOfJoining: true,
      dateOfExit: true,
      probationEndsAt: true,
      weeklyOffDays: true,
      overtimeEligible: true,
      bankName: true,
      bankAccountNo: true,
      ifscCode: true,
      panNumber: true,
      pfNumber: true,
      esiNumber: true,
      uanNumber: true,
      highestQualification: true,
      registrationNo: true,
      emergencyContactName: true,
      emergencyContactPhone: true,
      notes: true,
      department: { select: { id: true, name: true } },
      defaultShift: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, email: true, phone: true, designation: true } },
      reportingTo: { select: { id: true, name: true } },
      payslips: {
        orderBy: { createdAt: "desc" },
        take: 6,
        select: {
          id: true,
          payslipNo: true,
          netPay: true,
          grossEarnings: true,
          status: true,
          run: { select: { id: true, periodStart: true, status: true } },
        },
      },
      leaveRequests: {
        orderBy: { fromDate: "desc" },
        take: 6,
        select: {
          id: true,
          requestNo: true,
          fromDate: true,
          toDate: true,
          days: true,
          status: true,
          leaveType: { select: { name: true } },
        },
      },
    },
  })
}

/** Login options that are not already attached to a staff record. */
export async function listUnlinkedUsers(context: SessionContext) {
  return prisma.user.findMany({
    where: {
      facilityId: context.facilityId ?? "",
      isActive: true,
      employeeProfile: { is: null },
    },
    orderBy: { name: "asc" },
    take: 200,
    select: { id: true, name: true, email: true, designation: true },
  })
}

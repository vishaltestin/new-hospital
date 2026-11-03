"use server"

/**
 * Workforce actions — staff records, rosters, attendance, leave and payroll.
 *
 * The rules that matter:
 *
 *   • An employee record is the payroll subject. A login (`User`) is optional,
 *     but a staff code is not: it is unique per organisation and never reused,
 *     because a payslip points at it forever.
 *   • Attendance is one row per employee per day (a unique index, not a hope).
 *     Marking the same day twice updates the row rather than stacking a second.
 *   • Absence is the only thing that reduces pay. An unmarked day is paid —
 *     Indian payroll pays the month, and the roster is what the day was
 *     supposed to be. This is why `payableDays = daysInMonth − lopDays`.
 *   • A salary revision is a new row with a later `effectiveFrom`. Nothing is
 *     edited, so every past payslip can be rebuilt from the structure that was
 *     in force when it was run.
 *   • A payslip is frozen the moment its run is approved: recomputation is
 *     refused, and payment only moves an approved run forward.
 */
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { authenticatedAction, protectedAction } from "@/lib/rbac/guard"
import { prisma, type Tx } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { emitForRole, emitQuietly } from "@/lib/notifications/writer"
import { consumeSequence } from "@/lib/sequences"
import { dateOnlyUtc, zonedMinutesToUtc } from "@/lib/time/zone"
import {
  attendanceSummary,
  computePayslip,
  daysInMonth,
  eachDay,
  isoDay,
  leaveAvailable,
  leaveDaysCount,
  overtimeFor,
  parseWeeklyOff,
  runTotals,
  shiftMinutes,
  workedMinutes as minutesBetweenDates,
  lateMinutes as lateAgainstShift,
  type Money,
  type StructureLineInput,
} from "@/lib/hr/rules"
import {
  attendanceBulkSchema,
  attendanceSchema,
  employeeSchema,
  holidaySchema,
  leaveDecisionSchema,
  leaveRequestSchema,
  leaveTypeSchema,
  payrollDecisionSchema,
  payrollRunSchema,
  rosterEntrySchema,
  salaryStructureSchema,
  shiftSchema,
} from "@/lib/validation/hr"

const idOnlySchema = z.object({ id: z.string().min(20).max(40) })

function revalidateHr(extra: string[] = []) {
  revalidatePath("/hr")
  revalidatePath("/hr/attendance")
  revalidatePath("/hr/leave")
  revalidatePath("/hr/roster")
  revalidatePath("/payroll")
  for (const path of extra) revalidatePath(path)
}

function num(value: Money | { toString(): string } | null | undefined): number {
  if (value === null || value === undefined) return 0
  return Number(value.toString())
}

function timezoneOf(context: { organization: { timezone: string } | null }) {
  return context.organization?.timezone ?? "Asia/Kolkata"
}

// ─── Staff records ──────────────────────────────────────────────────────────

export const upsertEmployee = protectedAction<unknown, { id: string; code: string }>(
  "hr:manage",
  async (context, input) => {
    const parsed = employeeSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const clash = await prisma.employeeProfile.findFirst({
      where: {
        organizationId: context.organizationId,
        code: data.code.toUpperCase(),
        ...(data.id ? { id: { not: data.id } } : {}),
      },
      select: { id: true, designation: true },
    })
    if (clash) {
      return actionError(`Staff code ${data.code.toUpperCase()} is already in use.`, {
        code: "CONFLICT",
      })
    }

    if (data.userId) {
      const linked = await prisma.employeeProfile.findFirst({
        where: { userId: data.userId, ...(data.id ? { id: { not: data.id } } : {}) },
        select: { code: true },
      })
      if (linked) {
        return actionError(
          `That login is already attached to staff record ${linked.code}.`,
          { code: "CONFLICT" }
        )
      }
    }

    const payload = {
      organizationId: context.organizationId,
      facilityId: context.facilityId,
      code: data.code.toUpperCase(),
      designation: data.designation,
      grade: data.grade || null,
      employmentType: data.employmentType,
      status: data.status,
      departmentId: data.departmentId || null,
      userId: data.userId || null,
      reportingToId: data.reportingToId || null,
      defaultShiftId: data.defaultShiftId || null,
      dateOfJoining: dateOnlyUtc(data.dateOfJoining),
      dateOfExit: data.dateOfExit ? dateOnlyUtc(data.dateOfExit) : null,
      probationEndsAt: data.probationEndsAt ? dateOnlyUtc(data.probationEndsAt) : null,
      weeklyOffDays: data.weeklyOffDays || "0",
      overtimeEligible: data.overtimeEligible,
      bankName: data.bankName || null,
      bankAccountNo: data.bankAccountNo || null,
      ifscCode: data.ifscCode || null,
      panNumber: data.panNumber || null,
      pfNumber: data.pfNumber || null,
      esiNumber: data.esiNumber || null,
      uanNumber: data.uanNumber || null,
      highestQualification: data.highestQualification || null,
      registrationNo: data.registrationNo || null,
      emergencyContactName: data.emergencyContactName || null,
      emergencyContactPhone: data.emergencyContactPhone || null,
      notes: data.notes || null,
    }

    const employee = data.id
      ? await prisma.employeeProfile.update({ where: { id: data.id }, data: payload })
      : await prisma.employeeProfile.create({ data: payload })

    // Keep the login's denormalised copy in step — the sidebar and audit trail
    // both read `User.designation`.
    if (employee.userId) {
      await prisma.user.update({
        where: { id: employee.userId },
        data: {
          employeeCode: employee.code,
          designation: employee.designation,
          departmentId: employee.departmentId,
        },
      })
    }

    revalidateHr()
    return actionOk(
      { id: employee.id, code: employee.code },
      data.id ? `${employee.code} updated` : `${employee.code} added to the staff register`
    )
  }
)

export const upsertShift = protectedAction<unknown, { id: string; code: string }>(
  "hr:manage",
  async (context, input) => {
    const parsed = shiftSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const payload = {
      facilityId: context.facilityId,
      code: data.code.toUpperCase(),
      name: data.name,
      startMinute: data.startMinute,
      endMinute: data.endMinute,
      breakMinutes: data.breakMinutes,
      graceMinutes: data.graceMinutes,
      isNight: data.isNight,
      isActive: data.isActive,
    }

    const shift = data.id
      ? await prisma.shift.update({ where: { id: data.id }, data: payload })
      : await prisma.shift.create({ data: payload })

    revalidateHr()
    return actionOk({ id: shift.id, code: shift.code }, `${shift.name} saved`)
  }
)

export const upsertHoliday = protectedAction<unknown, { id: string }>(
  "hr:manage",
  async (context, input) => {
    const parsed = holidaySchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const day = dateOnlyUtc(data.date)
    const clash = await prisma.holiday.findFirst({
      where: { facilityId: context.facilityId, date: day, ...(data.id ? { id: { not: data.id } } : {}) },
      select: { name: true },
    })
    if (clash) {
      return actionError(`${data.date} is already marked as ${clash.name}.`, { code: "CONFLICT" })
    }

    const holiday = data.id
      ? await prisma.holiday.update({
          where: { id: data.id },
          data: { date: day, name: data.name, isOptional: data.isOptional },
        })
      : await prisma.holiday.create({
          data: {
            facilityId: context.facilityId,
            date: day,
            name: data.name,
            isOptional: data.isOptional,
          },
        })

    revalidateHr()
    return actionOk({ id: holiday.id }, `${holiday.name} added to the holiday list`)
  }
)

// ─── Roster ─────────────────────────────────────────────────────────────────

export const assignRoster = protectedAction<unknown, { created: number; entryIds: string[] }>(
  "hr:manage",
  async (context, input) => {
    const parsed = rosterEntrySchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const employee = await prisma.employeeProfile.findFirst({
      where: { id: data.employeeId, facilityId: context.facilityId },
      select: { id: true, code: true },
    })
    if (!employee) return actionError("Employee not found in this facility.", { code: "NOT_FOUND" })

    const ids: string[] = []
    for (const day of data.dates) {
      const entry = await prisma.rosterEntry.upsert({
        where: { employeeId_date: { employeeId: employee.id, date: dateOnlyUtc(day) } },
        update: {
          shiftId: data.shiftId,
          departmentId: data.departmentId || null,
          status: "PLANNED",
          note: data.note || null,
          createdById: context.userId,
        },
        create: {
          facilityId: context.facilityId,
          employeeId: employee.id,
          shiftId: data.shiftId,
          departmentId: data.departmentId || null,
          date: dateOnlyUtc(day),
          status: "PLANNED",
          note: data.note || null,
          createdById: context.userId,
        },
      })
      ids.push(entry.id)
    }

    revalidateHr(["/hr/roster"])
    return actionOk(
      { created: ids.length, entryIds: ids },
      `${employee.code} rostered for ${ids.length} day(s)`
    )
  }
)

export const cancelRosterEntry = protectedAction<unknown, { id: string }>(
  "hr:manage",
  async (context, input) => {
    const parsed = idOnlySchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const entry = await prisma.rosterEntry.findFirst({
      where: { id: parsed.data.id, facilityId: context.facilityId ?? "" },
      select: { id: true, employee: { select: { code: true } } },
    })
    if (!entry) return actionError("Roster entry not found.", { code: "NOT_FOUND" })

    await prisma.rosterEntry.update({ where: { id: entry.id }, data: { status: "CANCELLED" } })
    revalidateHr()
    return actionOk({ id: entry.id }, `Duty for ${entry.employee.code} cancelled`)
  }
)


// ─── Attendance ─────────────────────────────────────────────────────────────

export const markAttendance = protectedAction<unknown, { id: string; status: string }>(
  "hr:manage",
  async (context, input) => {
    const parsed = attendanceSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const employee = await prisma.employeeProfile.findFirst({
      where: { id: data.employeeId, facilityId: context.facilityId },
      select: { id: true, code: true, overtimeEligible: true },
    })
    if (!employee) return actionError("Employee not found in this facility.", { code: "NOT_FOUND" })

    const shift = data.shiftId
      ? await prisma.shift.findFirst({
          where: { id: data.shiftId, facilityId: context.facilityId },
          select: { id: true, startMinute: true, endMinute: true, breakMinutes: true, graceMinutes: true },
        })
      : null

    const timezone = timezoneOf(context)
    const checkIn =
      data.checkInMinute === null || data.checkInMinute === undefined
        ? null
        : zonedMinutesToUtc(data.date, data.checkInMinute, timezone)
    let checkOut =
      data.checkOutMinute === null || data.checkOutMinute === undefined
        ? null
        : zonedMinutesToUtc(data.date, data.checkOutMinute, timezone)
    // A shift that ends after midnight finishes on the next calendar day.
    if (checkIn && checkOut && checkOut.getTime() <= checkIn.getTime()) {
      checkOut = new Date(checkOut.getTime() + 86_400_000)
    }

    const worked = minutesBetweenDates(checkIn, checkOut)
    const breakMinutes = shift?.breakMinutes ?? 0
    const netWorked = Math.max(0, worked - breakMinutes)
    const standard = shift ? shiftMinutes(shift.startMinute, shift.endMinute) : 8 * 60

    const payload = {
      facilityId: context.facilityId,
      employeeId: employee.id,
      shiftId: shift?.id ?? null,
      date: dateOnlyUtc(data.date),
      status: data.status,
      source: "MANUAL" as const,
      checkInAt: checkIn,
      checkOutAt: checkOut,
      workedMinutes: data.status === "PRESENT" || data.status === "HALF_DAY" ? netWorked : 0,
      overtimeMinutes:
        employee.overtimeEligible && (data.status === "PRESENT" || data.status === "ON_DUTY")
          ? overtimeFor(netWorked, standard)
          : 0,
      lateMinutes:
        checkIn && shift
          ? lateAgainstShift(shift.startMinute, minutesOfDay(checkIn, timezone), shift.graceMinutes)
          : 0,
      markedById: context.userId,
      note: data.note || null,
    }

    const record = await prisma.attendanceRecord.upsert({
      where: { employeeId_date: { employeeId: employee.id, date: payload.date } },
      update: payload,
      create: payload,
    })

    revalidateHr(["/hr/attendance"])
    return actionOk(
      { id: record.id, status: record.status },
      `${employee.code} marked ${data.status.toLowerCase().replace("_", " ")} on ${data.date}`
    )
  }
)

export const markAttendanceBulk = protectedAction<unknown, { marked: number }>(
  "hr:manage",
  async (context, input) => {
    const parsed = attendanceBulkSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const day = dateOnlyUtc(data.date)
    let marked = 0
    for (const entry of data.entries) {
      await prisma.attendanceRecord.upsert({
        where: { employeeId_date: { employeeId: entry.employeeId, date: day } },
        update: {
          status: entry.status,
          shiftId: entry.shiftId || null,
          markedById: context.userId,
        },
        create: {
          facilityId: context.facilityId,
          employeeId: entry.employeeId,
          shiftId: entry.shiftId || null,
          date: day,
          status: entry.status,
          source: "MANUAL",
          markedById: context.userId,
        },
      })
      marked += 1
    }

    revalidateHr(["/hr/attendance"])
    return actionOk({ marked }, `${marked} attendance record(s) saved for ${data.date}`)
  }
)

function minutesOfDay(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date)
  const [hours, minutes] = parts.split(":").map(Number)
  return hours * 60 + minutes
}

// ─── Leave ──────────────────────────────────────────────────────────────────

export const upsertLeaveType = protectedAction<unknown, { id: string; code: string }>(
  "hr:manage",
  async (context, input) => {
    const parsed = leaveTypeSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId) {
      return actionError("Your account is not attached to an organisation.", { code: "FORBIDDEN" })
    }

    const payload = {
      organizationId: context.organizationId,
      code: data.code.toUpperCase(),
      name: data.name,
      annualQuota: data.annualQuota,
      isPaid: data.isPaid,
      allowHalfDay: data.allowHalfDay,
      maxConsecutive: data.maxConsecutive ?? null,
      requiresDocument: data.requiresDocument,
      isActive: data.isActive,
    }

    const type = data.id
      ? await prisma.leaveType.update({ where: { id: data.id }, data: payload })
      : await prisma.leaveType.create({ data: payload })

    revalidateHr()
    return actionOk({ id: type.id, code: type.code }, `${type.name} saved`)
  }
)

/**
 * Self-service by default: a signed-in user applies for the staff record their
 * login is attached to. HR (or an admin) may apply on anyone's behalf.
 */
export const applyLeave = authenticatedAction<unknown, { id: string; requestNo: string; days: number }>(
  async (context, input) => {
    const parsed = leaveRequestSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const own = await prisma.employeeProfile.findFirst({
      where: { userId: context.userId },
      select: { id: true, code: true, weeklyOffDays: true, status: true },
    })
    const canManage = context.can("hr:manage")
    if (!canManage && own?.id !== data.employeeId) {
      return actionError("You can only apply for your own leave.", { code: "FORBIDDEN" })
    }

    const employee = await prisma.employeeProfile.findFirst({
      where: { id: data.employeeId, facilityId: context.facilityId },
      select: { id: true, code: true, weeklyOffDays: true, status: true },
    })
    if (!employee) return actionError("Employee not found in this facility.", { code: "NOT_FOUND" })
    if (employee.status !== "ACTIVE" && employee.status !== "ON_LEAVE") {
      return actionError("This staff record is not active.", { code: "CONFLICT" })
    }

    const type = await prisma.leaveType.findFirst({
      where: { id: data.leaveTypeId, organizationId: context.organizationId, isActive: true },
    })
    if (!type) return actionError("Leave type not found.", { code: "NOT_FOUND" })
    if (data.isHalfDay && !type.allowHalfDay) {
      return actionError(`${type.name} cannot be taken as a half day.`, { code: "VALIDATION" })
    }
    if (data.isHalfDay && data.fromDate !== data.toDate) {
      return actionError("A half day has to be a single date.", { code: "VALIDATION" })
    }

    const holidays = await prisma.holiday.findMany({
      where: {
        facilityId: context.facilityId,
        date: {
          in: eachDay(data.fromDate, data.toDate).map((day) => dateOnlyUtc(day)),
        },
      },
      select: { date: true },
    })
    const days = leaveDaysCount(data.fromDate, data.toDate, {
      weeklyOff: parseWeeklyOff(employee.weeklyOffDays),
      holidays: holidays.map((row) => isoDay(row.date)),
      isHalfDay: data.isHalfDay,
    })
    if (days <= 0) {
      return actionError(
        "Those dates are all weekly offs or holidays — there is nothing to apply for.",
        { code: "VALIDATION" }
      )
    }
    if (type.maxConsecutive && days > type.maxConsecutive) {
      return actionError(
        `${type.name} allows at most ${type.maxConsecutive} consecutive day(s).`,
        { code: "VALIDATION" }
      )
    }

    const overlapping = await prisma.leaveRequest.findMany({
      where: {
        employeeId: employee.id,
        status: { in: ["PENDING", "APPROVED"] },
        fromDate: { lte: dateOnlyUtc(data.toDate) },
        toDate: { gte: dateOnlyUtc(data.fromDate) },
      },
      select: { requestNo: true, status: true },
    })
    if (overlapping.length > 0) {
      return actionError(
        `These dates overlap ${overlapping[0].requestNo} (${overlapping[0].status.toLowerCase()}).`,
        { code: "CONFLICT" }
      )
    }

    // Paid leave is checked against the balance; unpaid leave never is.
    if (type.isPaid) {
      const year = Number(data.fromDate.slice(0, 4))
      const balance =
        (await prisma.leaveBalance.findUnique({
          where: {
            employeeId_leaveTypeId_year: {
              employeeId: employee.id,
              leaveTypeId: type.id,
              year,
            },
          },
        })) ??
        (await prisma.leaveBalance.create({
          data: {
            employeeId: employee.id,
            leaveTypeId: type.id,
            year,
            entitled: type.annualQuota,
          },
        }))

      const available = leaveAvailable({
        entitled: num(balance.entitled),
        carriedForward: num(balance.carriedForward),
        adjusted: num(balance.adjusted),
        used: num(balance.used),
      })
      if (available + 1e-9 < days) {
        return actionError(
          `Only ${available} day(s) of ${type.name} are left — ${days} requested.`,
          { code: "CONFLICT" }
        )
      }
    }

    const request = await prisma.$transaction(async (tx) => {
      const sequence = await consumeSequence(tx as unknown as Tx, "hr.leave")
      return tx.leaveRequest.create({
        data: {
          requestNo: sequence.formatted,
          organizationId: context.organizationId!,
          facilityId: context.facilityId!,
          employeeId: employee.id,
          leaveTypeId: type.id,
          fromDate: dateOnlyUtc(data.fromDate),
          toDate: dateOnlyUtc(data.toDate),
          days,
          isHalfDay: data.isHalfDay,
          reason: data.reason,
          contactNumber: data.contactNumber || null,
          status: "PENDING",
        },
      })
    })

    await emitForRole({
      roleSlug: "hr-manager",
      organizationId: context.organizationId,
      facilityId: context.facilityId,
      type: "APPROVAL",
      title: `Leave request ${request.requestNo}`,
      body: `${employee.code} asked for ${days} day(s) of ${type.name} from ${data.fromDate}${
        data.toDate !== data.fromDate ? ` to ${data.toDate}` : ""
      }${data.reason ? ` — "${data.reason}"` : ""}.`,
      link: "/hr/leave",
      entity: "LeaveRequest",
      entityId: request.id,
      createdById: context.userId,
    })

    revalidateHr(["/hr/leave"])
    return actionOk(
      { id: request.id, requestNo: request.requestNo, days },
      `${request.requestNo} applied for — ${days} day(s)`
    )
  }
)

export const decideLeave = protectedAction<unknown, { id: string; status: string }>(
  "hr:leave",
  async (context, input) => {
    const parsed = leaveDecisionSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const request = await prisma.leaveRequest.findFirst({
      where: { id: data.requestId, ...(context.facilityId ? { facilityId: context.facilityId } : {}) },
      select: {
        id: true,
        requestNo: true,
        status: true,
        employeeId: true,
        fromDate: true,
        toDate: true,
        days: true,
        isHalfDay: true,
        facilityId: true,
        leaveType: { select: { id: true, name: true, isPaid: true } },
        employee: { select: { id: true, code: true, weeklyOffDays: true } },
      },
    })
    if (!request) return actionError("Leave request not found.", { code: "NOT_FOUND" })
    if (request.status !== "PENDING") {
      return actionError(`${request.requestNo} was already ${request.status.toLowerCase()}.`, {
        code: "CONFLICT",
      })
    }
    if (request.employeeId ===
      (await prisma.employeeProfile.findFirst({ where: { userId: context.userId }, select: { id: true } }))?.id) {
      return actionError("You cannot decide your own leave.", { code: "FORBIDDEN" })
    }

    const days = num(request.days)
    const decision = data.decision

    await prisma.$transaction(async (tx) => {
      await tx.leaveRequest.update({
        where: { id: request.id },
        data: {
          status: decision,
          decidedById: context.userId,
          decidedAt: new Date(),
          decisionNote: data.note || null,
        },
      })

      if (decision !== "APPROVED") return

      // Approved leave is consumed from the balance and written to the calendar,
      // so payroll sees it without a second pass.
      const year = request.fromDate.getUTCFullYear()
      const balance = await tx.leaveBalance.findUnique({
        where: {
          employeeId_leaveTypeId_year: {
            employeeId: request.employeeId,
            leaveTypeId: request.leaveType.id,
            year,
          },
        },
      })
      if (balance) {
        await tx.leaveBalance.update({
          where: { id: balance.id },
          data: { used: { increment: days } },
        })
      } else {
        await tx.leaveBalance.create({
          data: {
            employeeId: request.employeeId,
            leaveTypeId: request.leaveType.id,
            year,
            entitled: 0,
            used: days,
          },
        })
      }

      const holidays = await tx.holiday.findMany({
        where: {
          facilityId: request.facilityId,
          date: { gte: request.fromDate, lte: request.toDate },
        },
        select: { date: true },
      })
      const holidayDays = new Set(holidays.map((row) => isoDay(row.date)))
      const weeklyOff = parseWeeklyOff(request.employee.weeklyOffDays)
      const fromISO = isoDay(request.fromDate)
      const toISO = isoDay(request.toDate)
      const daysToWrite = eachDay(fromISO, toISO).filter(
        (day) =>
          !holidayDays.has(day) &&
          !weeklyOff.has(new Date(`${day}T00:00:00.000Z`).getUTCDay()) &&
          !(request.isHalfDay && day !== fromISO)
      )

      for (const day of daysToWrite) {
        const status = request.isHalfDay
          ? "HALF_DAY"
          : request.leaveType.isPaid
            ? "LEAVE"
            : "ABSENT"
        await tx.attendanceRecord.upsert({
          where: { employeeId_date: { employeeId: request.employeeId, date: dateOnlyUtc(day) } },
          update: { status, markedById: context.userId, note: `${request.requestNo} (${request.leaveType.name})` },
          create: {
            facilityId: request.facilityId,
            employeeId: request.employeeId,
            date: dateOnlyUtc(day),
            status,
            source: "MANUAL",
            markedById: context.userId,
            note: `${request.requestNo} (${request.leaveType.name})`,
          },
        })
      }
    })

    // Tell the person who asked — but only if they have a login of their own.
    const requesterUser = await prisma.employeeProfile.findUnique({
      where: { id: request.employeeId },
      select: { userId: true },
    })
    if (requesterUser?.userId) {
      await emitQuietly({
        organizationId: context.organizationId,
        facilityId: request.facilityId,
        userId: requesterUser.userId,
        type: decision === "APPROVED" ? "INFO" : "TASK",
        title: `${request.requestNo} ${decision === "APPROVED" ? "approved" : decision.toLowerCase()}`,
        body: `${request.leaveType.name} leave from ${isoDay(request.fromDate)} to ${isoDay(
          request.toDate
        )} (${days} day(s)) was ${decision.toLowerCase()} by ${context.name}.${
          data.note ? ` Note: ${data.note}` : ""
        }`,
        link: "/hr/leave",
        entity: "LeaveRequest",
        entityId: request.id,
        createdById: context.userId,
      })
    }

    revalidateHr(["/hr/leave"])
    return actionOk(
      { id: request.id, status: decision },
      `${request.requestNo} ${decision === "APPROVED" ? "approved" : "rejected"}`
    )
  }
)

export const cancelLeave = authenticatedAction<unknown, { id: string }>(
  async (context, input) => {
    const parsed = idOnlySchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const request = await prisma.leaveRequest.findFirst({
      where: { id: parsed.data.id },
      select: { id: true, requestNo: true, status: true, employee: { select: { userId: true } } },
    })
    if (!request) return actionError("Leave request not found.", { code: "NOT_FOUND" })
    const own = request.employee.userId === context.userId
    if (!own && !context.can("hr:manage")) {
      return actionError("You can only withdraw your own leave.", { code: "FORBIDDEN" })
    }
    if (request.status !== "PENDING") {
      return actionError("Only a pending request can be withdrawn.", { code: "CONFLICT" })
    }

    await prisma.leaveRequest.update({ where: { id: request.id }, data: { status: "CANCELLED" } })
    revalidateHr(["/hr/leave"])
    return actionOk({ id: request.id }, `${request.requestNo} withdrawn`)
  }
)

// ─── Salary structures ──────────────────────────────────────────────────────

export const upsertSalaryStructure = protectedAction<unknown, { id: string; gross: number }>(
  "payroll:process",
  async (context, input) => {
    const parsed = salaryStructureSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const employee = await prisma.employeeProfile.findFirst({
      where: { id: data.employeeId, facilityId: context.facilityId ?? "" },
      select: { id: true, code: true },
    })
    if (!employee) return actionError("Employee not found in this facility.", { code: "NOT_FOUND" })

    const gross = data.lines
      .filter((line) => line.kind === "EARNING")
      .reduce((total, line) => total + line.amount, 0)
    if (gross <= 0) return actionError("A salary needs at least one earning component.", { code: "VALIDATION" })

    const effectiveFrom = dateOnlyUtc(data.effectiveFrom)

    const structure = await prisma.$transaction(async (tx) => {
      // A revision closes the previous one the day before it starts.
      await tx.salaryStructure.updateMany({
        where: { employeeId: employee.id, isActive: true },
        data: { isActive: false, effectiveTo: new Date(effectiveFrom.getTime() - 86_400_000) },
      })
      return tx.salaryStructure.create({
        data: {
          employeeId: employee.id,
          effectiveFrom,
          isActive: true,
          notes: data.notes || null,
          createdById: context.userId,
          lines: {
            create: data.lines.map((line, index) => ({
              kind: line.kind,
              code: line.code.toUpperCase(),
              name: line.name,
              amount: line.amount,
              isStatutory: ["PF", "ESI", "PT", "TDS"].includes(line.code.toUpperCase()),
              sortOrder: index,
            })),
          },
        },
      })
    })

    revalidateHr(["/payroll", `/hr/${employee.id}`])
    return actionOk({ id: structure.id, gross }, `Salary structure for ${employee.code} saved`)
  }
)

// ─── Payroll ────────────────────────────────────────────────────────────────

export const processPayroll = protectedAction<unknown, { runId: string; payslips: number; totalNet: number }>(
  "payroll:process",
  async (context, input) => {
    const parsed = payrollRunSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const [year, month] = data.period.split("-").map(Number)
    const daysInMonthValue = daysInMonth(year, month - 1)
    const periodStart = new Date(Date.UTC(year, month - 1, 1))
    const periodEnd = new Date(Date.UTC(year, month - 1, daysInMonthValue))

    const existing = await prisma.payrollRun.findUnique({
      where: { facilityId_periodStart: { facilityId: context.facilityId, periodStart } },
      select: { id: true, runNo: true, status: true },
    })
    if (existing && (existing.status === "APPROVED" || existing.status === "PAID")) {
      return actionError(
        `${existing.runNo} is ${existing.status.toLowerCase()} — a closed month cannot be recomputed.`,
        { code: "CONFLICT" }
      )
    }

    const employees = await prisma.employeeProfile.findMany({
      where: {
        facilityId: context.facilityId,
        status: { in: ["ACTIVE", "ON_LEAVE"] },
        dateOfJoining: { lte: periodEnd },
        OR: [{ dateOfExit: null }, { dateOfExit: { gte: periodStart } }],
      },
      select: {
        id: true,
        code: true,
        employmentType: true,
        overtimeEligible: true,
        structures: {
          where: { effectiveFrom: { lte: periodEnd } },
          orderBy: { effectiveFrom: "desc" },
          take: 1,
          select: {
            id: true,
            lines: {
              orderBy: { sortOrder: "asc" },
              select: { kind: true, code: true, name: true, amount: true },
            },
          },
        },
      },
    })

    const withStructure = employees.filter((employee) => employee.structures.length > 0)
    if (withStructure.length === 0) {
      return actionError("No staff member has a salary structure yet — nothing to run.", {
        code: "VALIDATION",
      })
    }

    const attendanceRows = await prisma.attendanceRecord.findMany({
      where: {
        employeeId: { in: withStructure.map((employee) => employee.id) },
        date: { gte: periodStart, lte: periodEnd },
      },
      select: {
        employeeId: true,
        status: true,
        workedMinutes: true,
        overtimeMinutes: true,
        lateMinutes: true,
      },
    })
    const byEmployee = new Map<string, typeof attendanceRows>()
    for (const row of attendanceRows) {
      const list = byEmployee.get(row.employeeId) ?? []
      list.push(row)
      byEmployee.set(row.employeeId, list)
    }

    const computed = withStructure.map((employee) => {
      const structure = employee.structures[0]
      const summary = attendanceSummary(byEmployee.get(employee.id) ?? [])
      const lopDays = summary.lopDays
      const payableDays = Math.max(0, daysInMonthValue - lopDays)
      const lines: StructureLineInput[] = structure.lines.map((line) => ({
        kind: line.kind as StructureLineInput["kind"],
        code: line.code,
        name: line.name,
        amount: num(line.amount),
      }))
      const statutory =
        employee.employmentType !== "CONSULTANT" && employee.employmentType !== "VISITING"
      const payslip = computePayslip({
        daysInMonth: daysInMonthValue,
        payableDays,
        lines,
        overtimeMinutes: summary.overtimeMinutes,
        overtimeEligible: employee.overtimeEligible,
        statutory,
      })
      return { employee, summary, payableDays, lopDays, payslip, statutory }
    })

    const totals = runTotals(
      computed.map((row) => ({
        grossEarnings: row.payslip.grossEarnings,
        totalDeductions: row.payslip.totalDeductions,
        netPay: row.payslip.netPay,
        employerPf: row.payslip.employerPf,
        daysLop: row.lopDays,
      }))
    )

    const run = await prisma.$transaction(async (tx) => {
      const sequence = existing
        ? { formatted: existing.runNo }
        : await consumeSequence(tx as unknown as Tx, "payroll.run")

      const header = existing
        ? await tx.payrollRun.update({
            where: { id: existing.id },
            data: {
              status: "COMPUTED",
              workingDays: daysInMonthValue,
              employeeCount: totals.employeeCount,
              totalGross: totals.totalGross,
              totalDeductions: totals.totalDeductions,
              totalNet: totals.totalNet,
              totalEmployerPf: totals.totalEmployerPf,
              processedById: context.userId,
              processedAt: new Date(),
              notes: data.notes || null,
            },
          })
        : await tx.payrollRun.create({
            data: {
              runNo: sequence.formatted,
              organizationId: context.organizationId!,
              facilityId: context.facilityId!,
              periodStart,
              periodEnd,
              status: "COMPUTED",
              workingDays: daysInMonthValue,
              employeeCount: totals.employeeCount,
              totalGross: totals.totalGross,
              totalDeductions: totals.totalDeductions,
              totalNet: totals.totalNet,
              totalEmployerPf: totals.totalEmployerPf,
              processedById: context.userId,
              processedAt: new Date(),
              notes: data.notes || null,
            },
          })

      // Recomputation replaces the drafts; nothing approved is ever touched.
      await tx.payslip.deleteMany({ where: { runId: header.id, status: "DRAFT" } })

      for (const row of computed) {
        const payslipNo = await consumeSequence(tx as unknown as Tx, "payroll.payslip")
        const slip = await tx.payslip.create({
          data: {
            payslipNo: payslipNo.formatted,
            runId: header.id,
            employeeId: row.employee.id,
            status: "DRAFT",
            daysInMonth: daysInMonthValue,
            daysPaid: row.payslip.payableDays,
            daysLop: row.lopDays,
            presentDays: row.summary.presentDays,
            leaveDays: row.summary.leaveDays,
            overtimeMinutes: row.summary.overtimeMinutes,
            grossEarnings: row.payslip.grossEarnings,
            totalDeductions: row.payslip.totalDeductions,
            netPay: row.payslip.netPay,
            employerPf: row.payslip.employerPf,
          },
        })
        if (row.payslip.lines.length > 0) {
          await tx.payslipLine.createMany({
            data: row.payslip.lines.map((line, index) => ({
              payslipId: slip.id,
              kind: line.kind,
              code: line.code,
              name: line.name,
              amount: line.amount,
              sortOrder: index,
              note: line.note ?? null,
            })),
          })
        }
      }

      return header
    })

    // Payroll is the one document where a second pair of eyes is not optional.
    await emitForRole({
      roleSlug: "hospital-admin",
      organizationId: context.organizationId,
      facilityId: context.facilityId,
      type: "APPROVAL",
      title: `${run.runNo} is ready for approval`,
      body: `${totals.employeeCount} payslip(s) computed, net ${totals.totalNet.toLocaleString(
        "en-IN"
      )}. Nothing is paid until the run is approved.`,
      link: `/payroll/${run.id}`,
      entity: "PayrollRun",
      entityId: run.id,
      createdById: context.userId,
    })

    revalidateHr(["/payroll", `/payroll/${run.id}`])
    return actionOk(
      { runId: run.id, payslips: totals.employeeCount, totalNet: totals.totalNet },
      `${run.runNo} computed — ${totals.employeeCount} payslip(s), net ${totals.totalNet}`
    )
  }
)

export const decidePayroll = protectedAction<
  unknown,
  { runId: string; status: string }
>(["payroll:approve", "payroll:process"], async (context, input) => {
  const parsed = payrollDecisionSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const run = await prisma.payrollRun.findFirst({
    where: { id: data.runId, ...(context.facilityId ? { facilityId: context.facilityId } : {}) },
    select: { id: true, runNo: true, status: true },
  })
  if (!run) return actionError("Payroll run not found.", { code: "NOT_FOUND" })

  if (data.action === "APPROVE") {
    if (!context.can("payroll:approve")) {
      return actionError('You need the "payroll:approve" permission to approve a run.', {
        code: "FORBIDDEN",
      })
    }
    if (run.status !== "COMPUTED") {
      return actionError(`${run.runNo} must be computed before it can be approved.`, {
        code: "CONFLICT",
      })
    }
    await prisma.$transaction(async (tx) => {
      await tx.payrollRun.update({
        where: { id: run.id },
        data: { status: "APPROVED", approvedById: context.userId, approvedAt: new Date() },
      })
      await tx.payslip.updateMany({ where: { runId: run.id }, data: { status: "FINALIZED" } })
    })
    revalidateHr(["/payroll", `/payroll/${run.id}`])
    return actionOk({ runId: run.id, status: "APPROVED" }, `${run.runNo} approved — payslips finalised`)
  }

  if (data.action === "PAY") {
    if (!context.can("payroll:approve")) {
      return actionError('You need the "payroll:approve" permission to release payment.', {
        code: "FORBIDDEN",
      })
    }
    if (run.status !== "APPROVED") {
      return actionError(`${run.runNo} has to be approved before it can be paid.`, {
        code: "CONFLICT",
      })
    }
    const paidAt = new Date()
    await prisma.$transaction(async (tx) => {
      await tx.payrollRun.update({ where: { id: run.id }, data: { status: "PAID", paidAt } })
      await tx.payslip.updateMany({ where: { runId: run.id }, data: { status: "PAID", paidAt } })
    })
    revalidateHr(["/payroll", `/payroll/${run.id}`])
    return actionOk({ runId: run.id, status: "PAID" }, `${run.runNo} marked paid`)
  }

  // CANCEL
  if (run.status === "PAID") {
    return actionError("A paid run cannot be cancelled.", { code: "CONFLICT" })
  }
  await prisma.$transaction(async (tx) => {
    await tx.payrollRun.update({ where: { id: run.id }, data: { status: "CANCELLED" } })
    await tx.payslip.deleteMany({ where: { runId: run.id, status: "DRAFT" } })
  })
  revalidateHr(["/payroll", `/payroll/${run.id}`])
  return actionOk({ runId: run.id, status: "CANCELLED" }, `${run.runNo} cancelled`)
})

import { z } from "zod"

const cuid = z.string().min(20, "Pick a record").max(40)
const text = (max: number) => z.string().trim().max(max)
const requiredText = (min: number, max: number, message: string) =>
  z.string().trim().min(min, message).max(max)
const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date of the form YYYY-MM-DD")

export const EMPLOYMENT_TYPES = [
  "PERMANENT",
  "CONTRACT",
  "PART_TIME",
  "INTERN",
  "CONSULTANT",
  "VISITING",
] as const

export const EMPLOYMENT_TYPE_LABELS: Record<(typeof EMPLOYMENT_TYPES)[number], string> = {
  PERMANENT: "Permanent",
  CONTRACT: "Contract",
  PART_TIME: "Part time",
  INTERN: "Intern",
  CONSULTANT: "Consultant",
  VISITING: "Visiting",
}

export const EMPLOYEE_STATUSES = [
  "ACTIVE",
  "ON_LEAVE",
  "SUSPENDED",
  "RESIGNED",
  "TERMINATED",
] as const

export const EMPLOYEE_STATUS_LABELS: Record<(typeof EMPLOYEE_STATUSES)[number], string> = {
  ACTIVE: "Active",
  ON_LEAVE: "On leave",
  SUSPENDED: "Suspended",
  RESIGNED: "Resigned",
  TERMINATED: "Terminated",
}

export const ATTENDANCE_STATUSES = [
  "PRESENT",
  "ABSENT",
  "LEAVE",
  "HALF_DAY",
  "WEEK_OFF",
  "HOLIDAY",
  "ON_DUTY",
] as const

export const ATTENDANCE_STATUS_LABELS: Record<(typeof ATTENDANCE_STATUSES)[number], string> = {
  PRESENT: "Present",
  ABSENT: "Absent",
  LEAVE: "On leave",
  HALF_DAY: "Half day",
  WEEK_OFF: "Weekly off",
  HOLIDAY: "Holiday",
  ON_DUTY: "On duty (outdoor)",
}

export const SALARY_COMPONENT_KINDS = ["EARNING", "DEDUCTION", "EMPLOYER"] as const

/** The earn/deduct head list the structure editor offers, with sensible defaults. */
export const SALARY_COMPONENTS = [
  { code: "BASIC", name: "Basic pay", kind: "EARNING" as const },
  { code: "HRA", name: "House rent allowance", kind: "EARNING" as const },
  { code: "TRANSPORT", name: "Transport allowance", kind: "EARNING" as const },
  { code: "SPECIAL", name: "Special allowance", kind: "EARNING" as const },
  { code: "NURSING", name: "Nursing allowance", kind: "EARNING" as const },
  { code: "ONCALL", name: "On-call allowance", kind: "EARNING" as const },
  { code: "UNIFORM", name: "Uniform allowance", kind: "EARNING" as const },
  { code: "CANTEEN", name: "Canteen recovery", kind: "DEDUCTION" as const },
  { code: "LOAN", name: "Salary advance recovery", kind: "DEDUCTION" as const },
  { code: "INSURANCE", name: "Group insurance", kind: "DEDUCTION" as const },
] as const

// ─── Employees ──────────────────────────────────────────────────────────────

export const employeeSchema = z.object({
  id: cuid.optional().nullable(),
  userId: cuid.optional().nullable(),
  departmentId: cuid.optional().nullable(),
  reportingToId: cuid.optional().nullable(),
  defaultShiftId: cuid.optional().nullable(),
  code: requiredText(2, 20, "Give the employee a staff code"),
  designation: requiredText(2, 80, "What is their designation"),
  grade: text(20).optional().nullable(),
  employmentType: z.enum(EMPLOYMENT_TYPES).default("PERMANENT"),
  status: z.enum(EMPLOYEE_STATUSES).default("ACTIVE"),
  dateOfJoining: isoDay,
  dateOfExit: isoDay.optional().nullable(),
  probationEndsAt: isoDay.optional().nullable(),
  weeklyOffDays: text(20).default("0"),
  overtimeEligible: z.boolean().default(false),
  bankName: text(80).optional().nullable(),
  bankAccountNo: text(30).optional().nullable(),
  ifscCode: text(15).optional().nullable(),
  panNumber: text(15).optional().nullable(),
  pfNumber: text(25).optional().nullable(),
  esiNumber: text(25).optional().nullable(),
  uanNumber: text(25).optional().nullable(),
  highestQualification: text(80).optional().nullable(),
  registrationNo: text(40).optional().nullable(),
  emergencyContactName: text(80).optional().nullable(),
  emergencyContactPhone: text(20).optional().nullable(),
  notes: text(800).optional().nullable(),
})

export const shiftSchema = z.object({
  id: cuid.optional().nullable(),
  code: requiredText(1, 12, "Give the shift a code"),
  name: requiredText(2, 60, "Give the shift a name"),
  startMinute: z.coerce.number().int().min(0).max(1439),
  endMinute: z.coerce.number().int().min(0).max(1439),
  breakMinutes: z.coerce.number().int().min(0).max(240).default(0),
  graceMinutes: z.coerce.number().int().min(0).max(120).default(10),
  isNight: z.boolean().default(false),
  isActive: z.boolean().default(true),
})

// ─── Roster & attendance ────────────────────────────────────────────────────

export const rosterEntrySchema = z.object({
  employeeId: cuid,
  shiftId: cuid,
  departmentId: cuid.optional().nullable(),
  /** One or more ISO days; the same shift is applied to each. */
  dates: z.array(isoDay).min(1, "Pick at least one day").max(31),
  note: text(200).optional().nullable(),
})

export const rosterPublishSchema = z.object({
  fromDate: isoDay,
  toDate: isoDay,
})

export const attendanceSchema = z.object({
  employeeId: cuid,
  date: isoDay,
  status: z.enum(ATTENDANCE_STATUSES).default("PRESENT"),
  shiftId: cuid.optional().nullable(),
  checkInMinute: z.coerce.number().int().min(0).max(1439).optional().nullable(),
  checkOutMinute: z.coerce.number().int().min(0).max(1439).optional().nullable(),
  note: text(200).optional().nullable(),
})

export const attendanceBulkSchema = z.object({
  date: isoDay,
  entries: z
    .array(
      z.object({
        employeeId: cuid,
        status: z.enum(ATTENDANCE_STATUSES),
        shiftId: cuid.optional().nullable(),
      })
    )
    .min(1, "Nothing to mark")
    .max(200),
})

// ─── Leave ──────────────────────────────────────────────────────────────────

export const leaveTypeSchema = z.object({
  id: cuid.optional().nullable(),
  code: requiredText(1, 12, "Give the leave type a code"),
  name: requiredText(2, 60, "Give the leave type a name"),
  annualQuota: z.coerce.number().int().min(0).max(366).default(12),
  isPaid: z.boolean().default(true),
  allowHalfDay: z.boolean().default(true),
  maxConsecutive: z.coerce.number().int().min(1).max(366).optional().nullable(),
  requiresDocument: z.boolean().default(false),
  isActive: z.boolean().default(true),
})

export const leaveRequestSchema = z
  .object({
    employeeId: cuid,
    leaveTypeId: cuid,
    fromDate: isoDay,
    toDate: isoDay,
    isHalfDay: z.boolean().default(false),
    reason: requiredText(3, 400, "Say why the leave is needed"),
    contactNumber: text(20).optional().nullable(),
  })
  .refine((data) => data.toDate >= data.fromDate, {
    message: "The leave cannot end before it starts",
    path: ["toDate"],
  })

export const leaveDecisionSchema = z.object({
  requestId: cuid,
  decision: z.enum(["APPROVED", "REJECTED"]),
  note: text(400).optional().nullable(),
})

export const holidaySchema = z.object({
  id: cuid.optional().nullable(),
  date: isoDay,
  name: requiredText(2, 80, "Name the holiday"),
  isOptional: z.boolean().default(false),
})

// ─── Payroll ────────────────────────────────────────────────────────────────

export const salaryStructureSchema = z.object({
  employeeId: cuid,
  effectiveFrom: isoDay,
  notes: text(400).optional().nullable(),
  lines: z
    .array(
      z.object({
        kind: z.enum(SALARY_COMPONENT_KINDS).default("EARNING"),
        code: requiredText(1, 16, "Component code"),
        name: requiredText(1, 60, "Component name"),
        amount: z.coerce.number().min(0).max(100_000_000),
      })
    )
    .min(1, "Add at least one component")
    .max(30),
})

export const payrollRunSchema = z.object({
  /** `YYYY-MM` for the pay month. */
  period: z.string().regex(/^\d{4}-\d{2}$/, "Pick the pay month"),
  notes: text(400).optional().nullable(),
})

export const payrollDecisionSchema = z.object({
  runId: cuid,
  action: z.enum(["COMPUTE", "APPROVE", "PAY", "CANCEL"]),
  note: text(400).optional().nullable(),
})

export const payslipPaySchema = z.object({
  payslipId: cuid,
  note: text(200).optional().nullable(),
})

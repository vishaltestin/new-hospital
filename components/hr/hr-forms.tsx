"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  BadgeCheck,
  Banknote,
  CalendarPlus,
  Check,
  ClipboardCheck,
  Loader2,
  Play,
  Plus,
  UserPlus,
  X,
  Undo2,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  cancelLeave,
  decideLeave,
  decidePayroll,
  applyLeave as applyLeaveAction,
  assignRoster,
  markAttendance,
  processPayroll,
  upsertEmployee,
  upsertHoliday,
  upsertLeaveType,
  upsertSalaryStructure,
  upsertShift,
} from "@/lib/actions/hr"
import { ATTENDANCE_STATUSES, ATTENDANCE_STATUS_LABELS, EMPLOYEE_STATUSES, EMPLOYEE_STATUS_LABELS, EMPLOYMENT_TYPES, EMPLOYMENT_TYPE_LABELS, SALARY_COMPONENTS, employeeSchema, shiftSchema, rosterEntrySchema, attendanceSchema, leaveTypeSchema, leaveRequestSchema, leaveDecisionSchema, salaryStructureSchema, payrollRunSchema, holidaySchema } from "@/lib/validation/hr"
import { formatMinutes } from "@/lib/time/zone"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useField, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"

type Option = { id: string; label: string }
type ShiftOption = {
  id: string
  label: string
  startMinute: number
  endMinute: number
  breakMinutes: number
}

const NONE = "none"

// ─── Staff ──────────────────────────────────────────────────────────────────

export interface EmployeeDefaults {
  id?: string
  code?: string
  designation?: string
  grade?: string | null
  departmentId?: string | null
  userId?: string | null
  reportingToId?: string | null
  defaultShiftId?: string | null
  employmentType?: string
  status?: string
  dateOfJoining?: string
  dateOfExit?: string | null
  probationEndsAt?: string | null
  weeklyOffDays?: string
  overtimeEligible?: boolean
  bankName?: string | null
  bankAccountNo?: string | null
  ifscCode?: string | null
  panNumber?: string | null
  pfNumber?: string | null
  esiNumber?: string | null
  uanNumber?: string | null
  highestQualification?: string | null
  registrationNo?: string | null
  emergencyContactName?: string | null
  emergencyContactPhone?: string | null
  notes?: string | null
}

export function EmployeeDialog({
  departments,
  shifts,
  logins,
  managers,
  defaults,
  trigger,
}: {
  departments: Option[]
  shifts: ShiftOption[]
  logins: Option[]
  managers: Option[]
  defaults?: EmployeeDefaults
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(employeeSchema, { defaultValues: {
    code: defaults?.code ?? "",
    designation: defaults?.designation ?? "",
    grade: defaults?.grade ?? "",
    departmentId: defaults?.departmentId ?? NONE,
    userId: defaults?.userId ?? NONE,
    reportingToId: defaults?.reportingToId ?? NONE,
    defaultShiftId: defaults?.defaultShiftId ?? NONE,
    employmentType: defaults?.employmentType ?? "PERMANENT",
    status: defaults?.status ?? "ACTIVE",
    dateOfJoining: defaults?.dateOfJoining ?? new Date().toISOString().slice(0, 10),
    dateOfExit: defaults?.dateOfExit ?? "",
    probationEndsAt: defaults?.probationEndsAt ?? "",
    weeklyOffDays: defaults?.weeklyOffDays ?? "0",
    overtimeEligible: defaults?.overtimeEligible ?? false,
    bankName: defaults?.bankName ?? "",
    bankAccountNo: defaults?.bankAccountNo ?? "",
    ifscCode: defaults?.ifscCode ?? "",
    panNumber: defaults?.panNumber ?? "",
    pfNumber: defaults?.pfNumber ?? "",
    esiNumber: defaults?.esiNumber ?? "",
    uanNumber: defaults?.uanNumber ?? "",
    highestQualification: defaults?.highestQualification ?? "",
    registrationNo: defaults?.registrationNo ?? "",
    emergencyContactName: defaults?.emergencyContactName ?? "",
    emergencyContactPhone: defaults?.emergencyContactPhone ?? "",
    notes: defaults?.notes ?? "",
  } })
  const [form, setForm] = useFormValues(fm)

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <UserPlus /> Add staff
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{defaults?.id ? "Edit staff record" : "New staff record"}</DialogTitle>
          <DialogDescription>
            The staff code is permanent — payslips and rosters point at it forever. A login is
            optional; a ward attendant may never sign in.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Staff code</Label>
            <Input
              value={form.code}
              onChange={(event) => set("code", event.target.value.toUpperCase())}
              placeholder="EMP-0042"
            />
            <FieldError control={fm.control} name="code" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Designation</Label>
            <Input
              value={form.designation}
              onChange={(event) => set("designation", event.target.value)}
              placeholder="Staff nurse"
            />
            <FieldError control={fm.control} name="designation" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Department</Label>
            <Select value={form.departmentId} onValueChange={(value) => set("departmentId", value)}>
              <SelectTrigger>
                <SelectValue placeholder="Pick a department" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Unassigned</SelectItem>
                {departments.map((department) => (
                  <SelectItem key={department.id} value={department.id}>
                    {department.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="departmentId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Login attached</Label>
            <Select value={form.userId} onValueChange={(value) => set("userId", value)}>
              <SelectTrigger>
                <SelectValue placeholder="No login" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No login</SelectItem>
                {logins.map((login) => (
                  <SelectItem key={login.id} value={login.id}>
                    {login.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="userId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Employment type</Label>
            <Select
              value={form.employmentType}
              onValueChange={(value) => set("employmentType", value)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EMPLOYMENT_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {EMPLOYMENT_TYPE_LABELS[type]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="employmentType" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Status</Label>
            <Select value={form.status} onValueChange={(value) => set("status", value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EMPLOYEE_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {EMPLOYEE_STATUS_LABELS[status]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="status" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Joined on</Label>
            <Input
              type="date"
              value={form.dateOfJoining}
              onChange={(event) => set("dateOfJoining", event.target.value)}
            />
            <FieldError control={fm.control} name="dateOfJoining" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Left on</Label>
            <Input
              type="date"
              value={form.dateOfExit}
              onChange={(event) => set("dateOfExit", event.target.value)}
            />
            <FieldError control={fm.control} name="dateOfExit" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Reports to</Label>
            <Select
              value={form.reportingToId}
              onValueChange={(value) => set("reportingToId", value)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Nobody" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Nobody</SelectItem>
                {managers.map((manager) => (
                  <SelectItem key={manager.id} value={manager.id}>
                    {manager.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="reportingToId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Default shift</Label>
            <Select
              value={form.defaultShiftId}
              onValueChange={(value) => set("defaultShiftId", value)}
            >
              <SelectTrigger>
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>None</SelectItem>
                {shifts.map((shift) => (
                  <SelectItem key={shift.id} value={shift.id}>
                    {shift.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="defaultShiftId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Weekly off (0 = Sunday)</Label>
            <Input
              value={form.weeklyOffDays}
              onChange={(event) => set("weeklyOffDays", event.target.value)}
              placeholder="0"
            />
            <FieldError control={fm.control} name="weeklyOffDays" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Probation ends</Label>
            <Input
              type="date"
              value={form.probationEndsAt}
              onChange={(event) => set("probationEndsAt", event.target.value)}
            />
            <FieldError control={fm.control} name="probationEndsAt" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">PAN</Label>
            <Input
              value={form.panNumber}
              onChange={(event) => set("panNumber", event.target.value.toUpperCase())}
            />
            <FieldError control={fm.control} name="panNumber" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">PF number</Label>
            <Input value={form.pfNumber} onChange={(event) => set("pfNumber", event.target.value)} />
            <FieldError control={fm.control} name="pfNumber" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">ESI number</Label>
            <Input
              value={form.esiNumber}
              onChange={(event) => set("esiNumber", event.target.value)}
            />
            <FieldError control={fm.control} name="esiNumber" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">UAN</Label>
            <Input value={form.uanNumber} onChange={(event) => set("uanNumber", event.target.value)} />
            <FieldError control={fm.control} name="uanNumber" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Bank</Label>
            <Input value={form.bankName} onChange={(event) => set("bankName", event.target.value)} />
            <FieldError control={fm.control} name="bankName" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Account number</Label>
            <Input
              value={form.bankAccountNo}
              onChange={(event) => set("bankAccountNo", event.target.value)}
            />
            <FieldError control={fm.control} name="bankAccountNo" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">IFSC</Label>
            <Input
              value={form.ifscCode}
              onChange={(event) => set("ifscCode", event.target.value.toUpperCase())}
            />
            <FieldError control={fm.control} name="ifscCode" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Qualification</Label>
            <Input
              value={form.highestQualification}
              onChange={(event) => set("highestQualification", event.target.value)}
            />
            <FieldError control={fm.control} name="highestQualification" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Emergency contact</Label>
            <Input
              value={form.emergencyContactName}
              onChange={(event) => set("emergencyContactName", event.target.value)}
            />
            <FieldError control={fm.control} name="emergencyContactName" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Emergency phone</Label>
            <Input
              value={form.emergencyContactPhone}
              onChange={(event) => set("emergencyContactPhone", event.target.value)}
            />
            <FieldError control={fm.control} name="emergencyContactPhone" />
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.overtimeEligible}
            onChange={(event) => set("overtimeEligible", event.target.checked)}
            className="size-4 rounded border-input"
          />
          <FieldError control={fm.control} name="overtimeEligible" />
          Overtime eligible (paid for hours beyond the shift)
        </label>

        <div className="space-y-1.5">
          <Label className="text-xs">Notes</Label>
          <Textarea
            value={form.notes}
            onChange={(event) => set("notes", event.target.value)}
            rows={2}
          />
          <FieldError control={fm.control} name="notes" />
        </div>

        <FormErrorSummary control={fm.control} names={["grade","registrationNo"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertEmployee({
                  id: defaults?.id ?? null,
                  code: form.code,
                  designation: form.designation,
                  grade: form.grade || null,
                  departmentId: form.departmentId === NONE ? null : form.departmentId,
                  userId: form.userId === NONE ? null : form.userId,
                  reportingToId: form.reportingToId === NONE ? null : form.reportingToId,
                  defaultShiftId: form.defaultShiftId === NONE ? null : form.defaultShiftId,
                  employmentType: form.employmentType,
                  status: form.status,
                  dateOfJoining: form.dateOfJoining,
                  dateOfExit: form.dateOfExit || null,
                  probationEndsAt: form.probationEndsAt || null,
                  weeklyOffDays: form.weeklyOffDays || "0",
                  overtimeEligible: form.overtimeEligible,
                  bankName: form.bankName || null,
                  bankAccountNo: form.bankAccountNo || null,
                  ifscCode: form.ifscCode || null,
                  panNumber: form.panNumber || null,
                  pfNumber: form.pfNumber || null,
                  esiNumber: form.esiNumber || null,
                  uanNumber: form.uanNumber || null,
                  highestQualification: form.highestQualification || null,
                  registrationNo: form.registrationNo || null,
                  emergencyContactName: form.emergencyContactName || null,
                  emergencyContactPhone: form.emergencyContactPhone || null,
                  notes: form.notes || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Check />}
            Save record
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ShiftDialog({ trigger }: { trigger?: React.ReactNode }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(shiftSchema, { defaultValues: {
    code: "MORNING",
    name: "Morning",
    startMinute: 480,
    endMinute: 960,
    breakMinutes: 30,
    graceMinutes: 10,
    isNight: false,
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <Plus /> New shift
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Shift</DialogTitle>
          <DialogDescription>
            A shift is minutes from midnight; a night shift is one whose end is before its start.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Code</Label>
            <Input
              value={form.code}
              onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })}
            />
            <FieldError control={fm.control} name="code" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
            <FieldError control={fm.control} name="name" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Starts</Label>
            <Input
              type="time"
              value={formatMinutes(form.startMinute)}
              onChange={(event) =>
                setForm({ ...form, startMinute: toMinutes(event.target.value, form.startMinute) })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Ends</Label>
            <Input
              type="time"
              value={formatMinutes(form.endMinute)}
              onChange={(event) =>
                setForm({ ...form, endMinute: toMinutes(event.target.value, form.endMinute) })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Break (minutes)</Label>
            <Input
              type="number"
              value={form.breakMinutes}
              onChange={(event) => setForm({ ...form, breakMinutes: Number(event.target.value) })}
            />
            <FieldError control={fm.control} name="breakMinutes" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Grace (minutes)</Label>
            <Input
              type="number"
              value={form.graceMinutes}
              onChange={(event) => setForm({ ...form, graceMinutes: Number(event.target.value) })}
            />
            <FieldError control={fm.control} name="graceMinutes" />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.isNight}
            onChange={(event) => setForm({ ...form, isNight: event.target.checked })}
            className="size-4 rounded border-input"
          />
          <FieldError control={fm.control} name="isNight" />
          Night shift
        </label>
        <FormErrorSummary control={fm.control} names={["startMinute","endMinute"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertShift(form)
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Shift saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Check />} Save shift
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function toMinutes(value: string, fallback: number) {
  const [hours, minutes] = value.split(":").map(Number)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return fallback
  return hours * 60 + minutes
}

// ─── Roster ─────────────────────────────────────────────────────────────────

export function RosterDialog({
  employees,
  shifts,
  departments,
  trigger,
}: {
  employees: Option[]
  shifts: ShiftOption[]
  departments: Option[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const today = new Date().toISOString().slice(0, 10)
  const fm = useZodForm(rosterEntrySchema, { defaultValues: {
    employeeId: employees[0]?.id ?? NONE,
    shiftId: shifts[0]?.id ?? NONE,
    departmentId: NONE,
    fromDate: today,
    days: 1,
    note: "",
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <CalendarPlus /> Roster duty
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Roster a duty</DialogTitle>
          <DialogDescription>
            One duty per employee per day — assigning the same day again replaces it rather than
            stacking a second shift.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Employee</Label>
            <Select
              value={form.employeeId}
              onValueChange={(value) => setForm({ ...form, employeeId: value })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Pick an employee" />
              </SelectTrigger>
              <SelectContent>
                {employees.map((employee) => (
                  <SelectItem key={employee.id} value={employee.id}>
                    {employee.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="employeeId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Shift</Label>
            <Select value={form.shiftId} onValueChange={(value) => setForm({ ...form, shiftId: value })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {shifts.map((shift) => (
                  <SelectItem key={shift.id} value={shift.id}>
                    {shift.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="shiftId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Department</Label>
            <Select
              value={form.departmentId}
              onValueChange={(value) => setForm({ ...form, departmentId: value })}
            >
              <SelectTrigger>
                <SelectValue placeholder="As posted" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>As posted</SelectItem>
                {departments.map((department) => (
                  <SelectItem key={department.id} value={department.id}>
                    {department.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="departmentId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Starting</Label>
            <Input
              type="date"
              value={form.fromDate}
              onChange={(event) => setForm({ ...form, fromDate: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Consecutive days</Label>
            <Input
              type="number"
              min={1}
              max={31}
              value={form.days}
              onChange={(event) => setForm({ ...form, days: Number(event.target.value) })}
            />
          </div>
        </div>
        <FormErrorSummary control={fm.control} names={["note"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const dates: string[] = []
                const start = new Date(`${form.fromDate}T00:00:00.000Z`)
                for (let index = 0; index < Math.max(1, form.days); index += 1) {
                  dates.push(new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10))
                }
                const result = await assignRoster({
                  employeeId: form.employeeId,
                  shiftId: form.shiftId,
                  departmentId: form.departmentId === NONE ? null : form.departmentId,
                  dates,
                  note: form.note || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Rostered")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <CalendarPlus />} Roster
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Attendance ─────────────────────────────────────────────────────────────

export function MarkAttendanceDialog({
  employeeId,
  employeeLabel,
  date,
  shifts,
  trigger,
}: {
  employeeId: string
  employeeLabel: string
  date: string
  shifts: ShiftOption[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(attendanceSchema, { defaultValues: {
    status: "PRESENT",
    shiftId: shifts[0]?.id ?? NONE,
    checkIn: "09:00",
    checkOut: "17:00",
    note: "",
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="xs" variant="outline">
            <ClipboardCheck /> Mark
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{employeeLabel}</DialogTitle>
          <DialogDescription>
            {date} — worked minutes, overtime and lateness are derived from the punch times against
            the shift, never typed in.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Status</Label>
            <Select value={form.status} onValueChange={(value) => setForm({ ...form, status: value })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ATTENDANCE_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {ATTENDANCE_STATUS_LABELS[status]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="status" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Shift</Label>
            <Select value={form.shiftId} onValueChange={(value) => setForm({ ...form, shiftId: value })}>
              <SelectTrigger>
                <SelectValue placeholder="No shift" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No shift</SelectItem>
                {shifts.map((shift) => (
                  <SelectItem key={shift.id} value={shift.id}>
                    {shift.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="shiftId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">In</Label>
            <Input
              type="time"
              value={form.checkIn}
              onChange={(event) => setForm({ ...form, checkIn: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Out</Label>
            <Input
              type="time"
              value={form.checkOut}
              onChange={(event) => setForm({ ...form, checkOut: event.target.value })}
            />
          </div>
        </div>
        <FormErrorSummary control={fm.control} names={["note"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await markAttendance({
                  employeeId,
                  date,
                  status: form.status,
                  shiftId: form.shiftId === NONE ? null : form.shiftId,
                  checkInMinute: form.checkIn ? toMinutes(form.checkIn, 540) : null,
                  checkOutMinute: form.checkOut ? toMinutes(form.checkOut, 1020) : null,
                  note: form.note || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Attendance saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <ClipboardCheck />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Leave ──────────────────────────────────────────────────────────────────

export function LeaveTypeDialog({ trigger }: { trigger?: React.ReactNode }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(leaveTypeSchema, { defaultValues: {
    code: "EL",
    name: "Earned leave",
    annualQuota: 18,
    isPaid: true,
    allowHalfDay: true,
    maxConsecutive: 15,
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <Plus /> Leave type
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Leave type</DialogTitle>
          <DialogDescription>
            The quota is the entitlement for a calendar year; an unpaid type is never checked
            against a balance.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Code</Label>
            <Input
              value={form.code}
              onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })}
            />
            <FieldError control={fm.control} name="code" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
            <FieldError control={fm.control} name="name" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Annual quota</Label>
            <Input
              type="number"
              value={form.annualQuota}
              onChange={(event) => setForm({ ...form, annualQuota: Number(event.target.value) })}
            />
            <FieldError control={fm.control} name="annualQuota" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Max consecutive</Label>
            <Input
              type="number"
              value={form.maxConsecutive}
              onChange={(event) => setForm({ ...form, maxConsecutive: Number(event.target.value) })}
            />
            <FieldError control={fm.control} name="maxConsecutive" />
          </div>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.isPaid}
              onChange={(event) => setForm({ ...form, isPaid: event.target.checked })}
              className="size-4 rounded border-input"
            />
            <FieldError control={fm.control} name="isPaid" />
            Paid
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.allowHalfDay}
              onChange={(event) => setForm({ ...form, allowHalfDay: event.target.checked })}
              className="size-4 rounded border-input"
            />
            <FieldError control={fm.control} name="allowHalfDay" />
            Half days allowed
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertLeaveType({
                  code: form.code,
                  name: form.name,
                  annualQuota: form.annualQuota,
                  isPaid: form.isPaid,
                  allowHalfDay: form.allowHalfDay,
                  maxConsecutive: form.maxConsecutive || null,
                  requiresDocument: false,
                  isActive: true,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Leave type saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Check />} Save type
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ApplyLeaveDialog({
  employees,
  leaveTypes,
  defaultEmployeeId,
  trigger,
}: {
  employees: Option[]
  leaveTypes: Option[]
  defaultEmployeeId?: string
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const today = new Date().toISOString().slice(0, 10)
  const fm = useZodForm(leaveRequestSchema, { defaultValues: {
    employeeId: defaultEmployeeId ?? employees[0]?.id ?? NONE,
    leaveTypeId: leaveTypes[0]?.id ?? NONE,
    fromDate: today,
    toDate: today,
    isHalfDay: false,
    reason: "",
    contactNumber: "",
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <CalendarPlus /> Apply for leave
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Leave application</DialogTitle>
          <DialogDescription>
            Weekly offs and holidays inside the range are not counted as leave days.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Employee</Label>
            <Select
              value={form.employeeId}
              onValueChange={(value) => setForm({ ...form, employeeId: value })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Pick an employee" />
              </SelectTrigger>
              <SelectContent>
                {employees.map((employee) => (
                  <SelectItem key={employee.id} value={employee.id}>
                    {employee.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="employeeId" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Leave type</Label>
            <Select
              value={form.leaveTypeId}
              onValueChange={(value) => setForm({ ...form, leaveTypeId: value })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Pick a type" />
              </SelectTrigger>
              <SelectContent>
                {leaveTypes.map((type) => (
                  <SelectItem key={type.id} value={type.id}>
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="leaveTypeId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">From</Label>
            <Input
              type="date"
              value={form.fromDate}
              onChange={(event) =>
                setForm({
                  ...form,
                  fromDate: event.target.value,
                  toDate: form.toDate < event.target.value ? event.target.value : form.toDate,
                })
              }
            />
            <FieldError control={fm.control} name="fromDate" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">To</Label>
            <Input
              type="date"
              value={form.toDate}
              onChange={(event) => setForm({ ...form, toDate: event.target.value })}
            />
            <FieldError control={fm.control} name="toDate" />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.isHalfDay}
            onChange={(event) => setForm({ ...form, isHalfDay: event.target.checked })}
            className="size-4 rounded border-input"
          />
          <FieldError control={fm.control} name="isHalfDay" />
          Half day (single date only)
        </label>
        <div className="space-y-1.5">
          <Label className="text-xs">Reason</Label>
          <Textarea
            value={form.reason}
            rows={2}
            onChange={(event) => setForm({ ...form, reason: event.target.value })}
          />
          <FieldError control={fm.control} name="reason" />
        </div>
        <FormErrorSummary control={fm.control} names={["contactNumber"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await applyLeaveAction({
                  employeeId: form.employeeId,
                  leaveTypeId: form.leaveTypeId,
                  fromDate: form.fromDate,
                  toDate: form.toDate,
                  isHalfDay: form.isHalfDay,
                  reason: form.reason,
                  contactNumber: form.contactNumber || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Applied")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Check />} Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function LeaveDecisionButtons({
  requestId,
  requestNo,
}: {
  requestId: string
  requestNo: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const fm = useZodForm(leaveDecisionSchema, {
    defaultValues: {
      decision: "APPROVED" as "APPROVED" | "REJECTED",
      note: "",
    },
  })
  const [decision, setDecision] = useField(fm, "decision")
  const [note, setNote] = useField(fm, "note")

  const run = (choice: "APPROVED" | "REJECTED", withNote: string) => fm.handleSubmit(() => ((choice: "APPROVED" | "REJECTED", withNote: string) =>
    startTransition(async () => {
      const result = await decideLeave({ requestId, decision: choice, note: withNote || null })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Decided")
      setOpen(false)
      router.refresh()
    }))(choice, withNote))()

  return (
    <>
      <div className="flex items-center gap-1">
        <Button size="xs" disabled={isPending} onClick={() => run("APPROVED", "")}>
          {isPending ? <Loader2 className="animate-spin" /> : <Check />} Approve
        </Button>
        <Button
          size="xs"
          variant="ghost"
          disabled={isPending}
          onClick={() => {
            setDecision("REJECTED")
            setOpen(true)
          }}
        >
          <X /> Reject
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reject {requestNo}</DialogTitle>
            <DialogDescription>The employee sees this note on their request.</DialogDescription>
          </DialogHeader>
          <Textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
          <FieldError control={fm.control} name="note" />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={isPending} onClick={() => run(decision, note)}>
              Reject request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

// ─── Payroll ────────────────────────────────────────────────────────────────

export function SalaryStructureDialog({
  employeeId,
  employeeLabel,
  existing,
  trigger,
}: {
  employeeId: string
  employeeLabel: string
  existing?: { code: string; name: string; kind: string; amount: number }[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(salaryStructureSchema, {
    defaultValues: {
      effectiveFrom: new Date().toISOString().slice(0, 10),
      lines: existing && existing.length > 0
      ? existing.map((line) => ({ ...line }))
      : [
          { code: "BASIC", name: "Basic pay", kind: "EARNING", amount: 40000 },
          { code: "HRA", name: "House rent allowance", kind: "EARNING", amount: 16000 },
          { code: "SPECIAL", name: "Special allowance", kind: "EARNING", amount: 8000 },
        ],
    },
  })
  const [effectiveFrom, setEffectiveFrom] = useField(fm, "effectiveFrom")
  const [lines, setLines] = useField(fm, "lines")

  const gross = lines
    .filter((line) => line.kind === "EARNING")
    .reduce((total, line) => total + Number(line.amount || 0), 0)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <Banknote /> Salary structure
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{employeeLabel} — salary structure</DialogTitle>
          <DialogDescription>
            A revision is a new version from a date. PF, ESI, professional tax and TDS are computed
            from these figures, never typed into a payslip.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label className="text-xs">Effective from</Label>
          <Input
            type="date"
            value={effectiveFrom}
            onChange={(event) => setEffectiveFrom(event.target.value)}
          />
          <FieldError control={fm.control} name="effectiveFrom" />
        </div>

        <div className="space-y-2">
          {lines.map((line, index) => (
            <div key={`${line.code}-${index}`} className="grid grid-cols-[1fr_110px_28px] gap-2">
              <Select
                value={line.code}
                onValueChange={(value) => {
                  const component = SALARY_COMPONENTS.find((item) => item.code === value)
                  setLines((current) =>
                    current.map((row, rowIndex) =>
                      rowIndex === index
                        ? {
                            ...row,
                            code: value,
                            name: component?.name ?? row.name,
                            kind: component?.kind ?? row.kind,
                          }
                        : row
                    )
                  )
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SALARY_COMPONENTS.map((component) => (
                    <SelectItem key={component.code} value={component.code}>
                      {component.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                value={line.amount}
                onChange={(event) =>
                  setLines((current) =>
                    current.map((row, rowIndex) =>
                      rowIndex === index ? { ...row, amount: Number(event.target.value) } : row
                    )
                  )
                }
              />
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
              >
                <X />
              </Button>
            </div>
          ))}
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setLines((current) => [
                ...current,
                { code: "SPECIAL", name: "Special allowance", kind: "EARNING", amount: 0 },
              ])
            }
          >
            <Plus /> Add component
          </Button>
        </div>

        <p className="text-sm">
          Monthly gross <span className="font-semibold">₹{gross.toLocaleString("en-IN")}</span>
        </p>

        <FormErrorSummary control={fm.control} names={["lines"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertSalaryStructure({
                  employeeId,
                  effectiveFrom,
                  notes: null,
                  lines: lines.map((line) => ({
                    kind: line.kind as "EARNING" | "DEDUCTION" | "EMPLOYER",
                    code: line.code,
                    name: line.name,
                    amount: Number(line.amount || 0),
                  })),
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Structure saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Check />} Save revision
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function RunPayrollDialog({ trigger }: { trigger?: React.ReactNode }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(payrollRunSchema, {
    defaultValues: {
      period: new Date().toISOString().slice(0, 7),
      notes: "",
    },
  })
  const [period, setPeriod] = useField(fm, "period")
  const [notes, setNotes] = useField(fm, "notes")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Play /> Run payroll
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Compute payroll</DialogTitle>
          <DialogDescription>
            Every active employee with a salary structure gets a payslip. Absence reduces pay;
            unmarked days are paid — the roster, not the punches, is the contract.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Pay month</Label>
            <Input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} />
            <FieldError control={fm.control} name="period" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Note</Label>
            <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
            <FieldError control={fm.control} name="notes" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await processPayroll({ period, notes: notes || null })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Payroll computed")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Play />} Compute
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PayrollActions({
  runId,
  status,
}: {
  runId: string
  status: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const run = (action: "APPROVE" | "PAY" | "CANCEL") =>
    startTransition(async () => {
      const result = await decidePayroll({ runId, action, note: null })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Updated")
      router.refresh()
    })

  return (
    <div className="flex items-center gap-1">
      {status === "COMPUTED" ? (
        <Button size="sm" disabled={isPending} onClick={() => run("APPROVE")}>
          {isPending ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Approve run
        </Button>
      ) : null}
      {status === "APPROVED" ? (
        <Button size="sm" disabled={isPending} onClick={() => run("PAY")}>
          {isPending ? <Loader2 className="animate-spin" /> : <Banknote />} Mark paid
        </Button>
      ) : null}
      {status !== "PAID" && status !== "CANCELLED" ? (
        <Button size="sm" variant="ghost" disabled={isPending} onClick={() => run("CANCEL")}>
          <X /> Cancel
        </Button>
      ) : null}
    </div>
  )
}

export function HolidayDialog({ trigger }: { trigger?: React.ReactNode }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(holidaySchema, { defaultValues: { date: new Date().toISOString().slice(0, 10), name: "" } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <Plus /> Holiday
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Holiday</DialogTitle>
          <DialogDescription>A holiday is never counted as leave.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Date</Label>
            <Input
              type="date"
              value={form.date}
              onChange={(event) => setForm({ ...form, date: event.target.value })}
            />
            <FieldError control={fm.control} name="date" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
            <FieldError control={fm.control} name="name" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertHoliday({
                  date: form.date,
                  name: form.name,
                  isOptional: false,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Holiday saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Check />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function WithdrawLeaveButton({
  requestId,
  requestNo,
}: {
  requestId: string
  requestNo: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  return (
    <Button
      size="xs"
      variant="ghost"
      className="text-muted-foreground"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          if (!window.confirm(`Withdraw leave request ${requestNo}?`)) return
          const result = await cancelLeave({ id: requestId })
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          toast.success(result.message ?? "Withdrawn")
          router.refresh()
        })
      }
    >
      {isPending ? <Loader2 className="animate-spin" /> : <Undo2 />} Withdraw
    </Button>
  )
}

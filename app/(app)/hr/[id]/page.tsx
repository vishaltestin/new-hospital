import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Banknote, CalendarDays, ClipboardList, UserRound } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { EmployeeDialog, SalaryStructureDialog } from "@/components/hr/hr-forms"
import {
  EmployeeStatusBadge,
  EmploymentTypeBadge,
  LeaveStatusBadge,
  PayslipStatusBadge,
} from "@/components/hr/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getEmployeeProfile,
  getLeaveBalances,
  getSalaryStructure,
  listDepartmentsForHr,
  listShifts,
} from "@/lib/queries/hr"
import { formatCurrency, formatDate, titleCase } from "@/lib/format"
import { formatMinutes } from "@/lib/time/zone"

export const metadata: Metadata = { title: "Staff record" }
export const dynamic = "force-dynamic"

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePermission("hr:read", { nextPath: "/hr" })
  const { id } = await params

  const employee = await getEmployeeProfile(context, id)
  if (!employee) notFound()

  const [structure, balances, departments, shifts] = await Promise.all([
    getSalaryStructure(context, id),
    getLeaveBalances(context, id),
    listDepartmentsForHr(context),
    listShifts(context),
  ])

  const canManage = context.can("hr:manage")
  const canPrice = context.can("payroll:process")
  const gross = (structure?.lines ?? [])
    .filter((line) => line.kind === "EARNING")
    .reduce((total, line) => total + Number(line.amount), 0)
  const deductions = (structure?.lines ?? [])
    .filter((line) => line.kind === "DEDUCTION")
    .reduce((total, line) => total + Number(line.amount), 0)

  const isoDate = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null)

  return (
    <div className="space-y-4">
      <PageHeader
        title={employee.user?.name ?? employee.designation}
        description={`${employee.code} · ${employee.designation} · ${employee.department?.name ?? "unassigned"}`}
        icon={UserRound}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Staff", href: "/hr" },
          { label: employee.code },
        ]}
        actions={
          <>
            {canManage ? (
              <EmployeeDialog
                departments={departments.map((department) => ({
                  id: department.id,
                  label: department.name,
                }))}
                shifts={shifts.map((shift) => ({
                  id: shift.id,
                  label: `${shift.name} (${formatMinutes(shift.startMinute)}–${formatMinutes(shift.endMinute)})`,
                  startMinute: shift.startMinute,
                  endMinute: shift.endMinute,
                  breakMinutes: shift.breakMinutes,
                }))}
                logins={
                  employee.user
                    ? [{ id: employee.user.id, label: `${employee.user.name} (${employee.user.email})` }]
                    : []
                }
                managers={[]}
                defaults={{
                  id: employee.id,
                  code: employee.code,
                  designation: employee.designation,
                  grade: employee.grade,
                  departmentId: employee.department?.id ?? null,
                  userId: employee.user?.id ?? null,
                  defaultShiftId: employee.defaultShift?.id ?? null,
                  employmentType: employee.employmentType,
                  status: employee.status,
                  dateOfJoining: isoDate(employee.dateOfJoining) ?? undefined,
                  dateOfExit: isoDate(employee.dateOfExit),
                  probationEndsAt: isoDate(employee.probationEndsAt),
                  weeklyOffDays: employee.weeklyOffDays,
                  overtimeEligible: employee.overtimeEligible,
                  bankName: employee.bankName,
                  bankAccountNo: employee.bankAccountNo,
                  ifscCode: employee.ifscCode,
                  panNumber: employee.panNumber,
                  pfNumber: employee.pfNumber,
                  esiNumber: employee.esiNumber,
                  uanNumber: employee.uanNumber,
                  highestQualification: employee.highestQualification,
                  registrationNo: employee.registrationNo,
                  emergencyContactName: employee.emergencyContactName,
                  emergencyContactPhone: employee.emergencyContactPhone,
                  notes: employee.notes,
                }}
                trigger={
                  <Button size="sm" variant="outline">
                    Edit record
                  </Button>
                }
              />
            ) : null}
            {canPrice ? (
              <SalaryStructureDialog
                employeeId={employee.id}
                employeeLabel={employee.code}
                existing={structure?.lines.map((line) => ({
                  code: line.code,
                  name: line.name,
                  kind: line.kind,
                  amount: Number(line.amount),
                }))}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Monthly gross"
          value={structure ? formatCurrency(gross) : "Not priced"}
          icon={Banknote}
          hint={structure ? `Effective ${formatDate(structure.effectiveFrom)}` : "Add a salary structure"}
        />
        <StatCard
          label="Structure deductions"
          value={formatCurrency(deductions)}
          icon={ClipboardList}
          hint="Recoveries the structure carries; statutory lines are added at run time"
        />
        <StatCard
          label="Joined"
          value={formatDate(employee.dateOfJoining)}
          icon={CalendarDays}
          hint={employee.probationEndsAt ? `Probation ends ${formatDate(employee.probationEndsAt)}` : "No probation on record"}
        />
        <StatCard
          label="Overtime"
          value={employee.overtimeEligible ? "Eligible" : "Not eligible"}
          icon={UserRound}
          hint={`Weekly off: ${employee.weeklyOffDays}`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Employment</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Status">
              <EmployeeStatusBadge status={employee.status} />
            </Row>
            <Row label="Type">
              <EmploymentTypeBadge type={employee.employmentType} />
            </Row>
            <Row label="Grade">{employee.grade ?? "—"}</Row>
            <Row label="Reports to">{employee.reportingTo?.name ?? "—"}</Row>
            <Row label="Default shift">{employee.defaultShift?.name ?? "—"}</Row>
            <Row label="Login">{employee.user?.email ?? "No login attached"}</Row>
            <Row label="Qualification">{employee.highestQualification ?? "—"}</Row>
            <Row label="Registration">{employee.registrationNo ?? "—"}</Row>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payroll identity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="PAN">{employee.panNumber ?? "—"}</Row>
            <Row label="PF number">{employee.pfNumber ?? "—"}</Row>
            <Row label="UAN">{employee.uanNumber ?? "—"}</Row>
            <Row label="ESI">{employee.esiNumber ?? "—"}</Row>
            <Row label="Bank">{employee.bankName ?? "—"}</Row>
            <Row label="Account">{employee.bankAccountNo ?? "—"}</Row>
            <Row label="IFSC">{employee.ifscCode ?? "—"}</Row>
            <Row label="Emergency">
              {employee.emergencyContactName
                ? `${employee.emergencyContactName} · ${employee.emergencyContactPhone ?? ""}`
                : "—"}
            </Row>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Leave balances</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {balances.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No balances yet — the first application opens the ledger.
              </p>
            ) : (
              balances.map((balance) => (
                <div key={balance.id} className="flex items-center justify-between text-sm">
                  <span>{balance.leaveType.name}</span>
                  <span className="font-medium">
                    {balance.available} /{" "}
                    {Number(balance.entitled) +
                      Number(balance.carriedForward) +
                      Number(balance.adjusted)}{" "}
                    days
                  </span>
                </div>
              ))
            )}
            <Button asChild size="sm" variant="ghost" className="mt-2">
              <Link href="/hr/leave">Open the leave desk</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Salary structure</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {structure ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Component</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead className="text-right">Monthly</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {structure.lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell className="text-sm">
                        {line.name}
                        <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                          {line.code}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {titleCase(line.kind)}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {formatCurrency(Number(line.amount))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="px-4 pb-4 text-sm text-muted-foreground">
                No structure yet — payroll will skip this employee until one exists.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent payslips</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {employee.payslips.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted-foreground">No payslips yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Payslip</TableHead>
                    <TableHead>Month</TableHead>
                    <TableHead className="text-right">Net</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {employee.payslips.map((payslip) => (
                    <TableRow key={payslip.id}>
                      <TableCell className="font-mono text-xs">
                        <Link href={`/payroll/${payslip.run.id}`} className="hover:underline">
                          {payslip.payslipNo}
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm">
                        {payslip.run.periodStart.toLocaleDateString("en-IN", {
                          month: "short",
                          year: "numeric",
                          timeZone: "UTC",
                        })}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {formatCurrency(Number(payslip.netPay))}
                      </TableCell>
                      <TableCell>
                        <PayslipStatusBadge status={payslip.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Leave history</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {employee.leaveRequests.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No leave applied for.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Request</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead className="text-right">Days</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employee.leaveRequests.map((request) => (
                  <TableRow key={request.id}>
                    <TableCell className="font-mono text-xs">{request.requestNo}</TableCell>
                    <TableCell className="text-sm">{request.leaveType.name}</TableCell>
                    <TableCell className="text-sm">{formatDate(request.fromDate)}</TableCell>
                    <TableCell className="text-sm">{formatDate(request.toDate)}</TableCell>
                    <TableCell className="text-right text-sm">{Number(request.days)}</TableCell>
                    <TableCell>
                      <LeaveStatusBadge status={request.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  )
}

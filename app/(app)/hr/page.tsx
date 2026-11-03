import type { Metadata } from "next"
import Link from "next/link"
import { Banknote, CalendarCheck2, CalendarDays, ClipboardList, Search, Users } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { EmployeeDialog } from "@/components/hr/hr-forms"
import { EmployeeStatusBadge, EmploymentTypeBadge } from "@/components/hr/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getStaffSummary,
  listDepartmentsForHr,
  listEmployees,
  listShifts,
  listUnlinkedUsers,
} from "@/lib/queries/hr"
import { formatCurrency, formatDate } from "@/lib/format"
import { formatMinutes } from "@/lib/time/zone"

export const metadata: Metadata = { title: "Staff register" }
export const dynamic = "force-dynamic"

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; departmentId?: string }>
}) {
  const context = await requirePermission("hr:read", { nextPath: "/hr" })
  const params = await searchParams

  const [employees, summary, departments, shifts, logins] = await Promise.all([
    listEmployees(context, {
      q: params.q,
      status: params.status,
      departmentId: params.departmentId,
    }),
    getStaffSummary(context),
    listDepartmentsForHr(context),
    listShifts(context),
    listUnlinkedUsers(context),
  ])

  const canManage = context.can("hr:manage")
  const departmentOptions = departments.map((department) => ({
    id: department.id,
    label: department.name,
  }))
  const shiftOptions = shifts.map((shift) => ({
    id: shift.id,
    label: `${shift.name} (${formatMinutes(shift.startMinute)}–${formatMinutes(shift.endMinute)})`,
    startMinute: shift.startMinute,
    endMinute: shift.endMinute,
    breakMinutes: shift.breakMinutes,
  }))

  return (
    <div className="space-y-4">
      <PageHeader
        title="Staff register"
        description="Who works here, on what terms, and what the monthly wage bill looks like before the run."
        icon={Users}
        breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Staff" }]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/hr/roster">
                <CalendarDays /> Roster
              </Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href="/hr/attendance">
                <CalendarCheck2 /> Attendance
              </Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href="/hr/leave">
                <ClipboardList /> Leave
              </Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href="/payroll">
                <Banknote /> Payroll
              </Link>
            </Button>
            {canManage ? (
              <EmployeeDialog
                departments={departmentOptions}
                shifts={shiftOptions}
                logins={logins.map((login) => ({
                  id: login.id,
                  label: `${login.name} (${login.email})`,
                }))}
                managers={employees
                  .filter((employee) => employee.user)
                  .map((employee) => ({
                    id: employee.user!.id,
                    label: `${employee.user!.name} — ${employee.designation}`,
                  }))}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active staff"
          value={summary.active}
          icon={Users}
          hint={`${summary.onLeave} on leave`}
        />
        <StatCard
          label="Monthly wage bill"
          value={formatCurrency(
            employees.reduce((total, employee) => total + employee.grossMonthly, 0)
          )}
          icon={Banknote}
          hint="Gross, before statutory deductions"
        />
        <StatCard
          label="On a salary structure"
          value={summary.withStructure}
          icon={ClipboardList}
          hint={
            summary.withoutStructure > 0
              ? `${summary.withoutStructure} still to be priced`
              : "Everyone is priced"
          }
        />
        <StatCard
          label="Departments staffed"
          value={summary.departments}
          icon={CalendarCheck2}
          hint="Distinct departments with people"
        />
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle className="text-base">Staff</CardTitle>
          <form className="flex flex-wrap items-center gap-2" action="/hr">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                name="q"
                defaultValue={params.q ?? ""}
                placeholder="Name, code or designation"
                className="h-8 w-56 pl-7"
              />
            </div>
            <Button type="submit" size="sm" variant="outline">
              Search
            </Button>
          </form>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Staff code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Designation</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Shift</TableHead>
                <TableHead className="text-right">Gross / month</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {employees.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                    No staff match that search.
                  </TableCell>
                </TableRow>
              ) : (
                employees.map((employee) => (
                  <TableRow key={employee.id}>
                    <TableCell className="font-mono text-xs">
                      <Link href={`/hr/${employee.id}`} className="hover:underline">
                        {employee.code}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {employee.user ? (
                        <Link href={`/hr/${employee.id}`} className="font-medium hover:underline">
                          {employee.user.name}
                        </Link>
                      ) : (
                        <Link href={`/hr/${employee.id}`} className="font-medium hover:underline">
                          {employee.designation}
                        </Link>
                      )}
                      {employee.user ? (
                        <p className="text-xs text-muted-foreground">{employee.user.email}</p>
                      ) : (
                        <p className="text-xs text-muted-foreground">No login</p>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">{employee.designation}</TableCell>
                    <TableCell className="text-sm">{employee.department?.name ?? "—"}</TableCell>
                    <TableCell>
                      <EmploymentTypeBadge type={employee.employmentType} />
                    </TableCell>
                    <TableCell className="text-sm">{formatDate(employee.dateOfJoining)}</TableCell>
                    <TableCell className="text-sm">
                      {employee.defaultShift?.name ?? "—"}
                      {employee.overtimeEligible ? (
                        <span className="ml-1 text-xs text-muted-foreground">OT</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right text-sm">
                      {employee.hasStructure ? (
                        formatCurrency(employee.grossMonthly)
                      ) : (
                        <span className="text-muted-foreground">not priced</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <EmployeeStatusBadge status={employee.status} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}

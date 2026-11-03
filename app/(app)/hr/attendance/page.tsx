import type { Metadata } from "next"
import { CalendarCheck2, Clock, UserMinus, Users } from "lucide-react"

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
import { MarkAttendanceDialog } from "@/components/hr/hr-forms"
import { AttendanceBadge } from "@/components/hr/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { getAttendanceDay, getAttendanceMonth, listShifts } from "@/lib/queries/hr"
import { formatMinutes } from "@/lib/time/zone"
import { todayISO } from "@/lib/time/zone"

export const metadata: Metadata = { title: "Attendance" }
export const dynamic = "force-dynamic"

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; period?: string }>
}) {
  const context = await requirePermission("hr:read", { nextPath: "/hr/attendance" })
  const params = await searchParams

  const date = params.date ?? todayISO(context.organization?.timezone ?? "Asia/Kolkata")
  const period = params.period ?? date.slice(0, 7)

  const [day, month, shifts] = await Promise.all([
    getAttendanceDay(context, date),
    getAttendanceMonth(context, period),
    listShifts(context),
  ])

  const canManage = context.can("hr:manage")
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
        title="Attendance"
        description="One row per person per day. Worked minutes, lateness and overtime are derived from the punch against the shift."
        icon={CalendarCheck2}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Staff", href: "/hr" },
          { label: "Attendance" },
        ]}
        actions={
          <form action="/hr/attendance" className="flex items-end gap-2">
            <Input type="date" name="date" defaultValue={date} className="h-8 w-40" />
            <Button type="submit" size="sm" variant="outline">
              Show day
            </Button>
          </form>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Marked"
          value={`${day.marked} / ${day.rows.length}`}
          icon={Users}
          hint={`${day.unmarked} still to mark for ${date}`}
        />
        <StatCard
          label="Present"
          value={day.summary.presentDays + day.summary.halfDays * 0.5}
          icon={CalendarCheck2}
          hint={`${day.summary.halfDays} half day(s)`}
        />
        <StatCard
          label="Absent"
          value={day.summary.absentDays}
          icon={UserMinus}
          hint={`${day.summary.leaveDays} on leave`}
        />
        <StatCard
          label="Overtime booked"
          value={`${Math.round(day.summary.overtimeMinutes / 6) / 10} h`}
          icon={Clock}
          hint={`${day.summary.lateMinutes} minutes late across the day`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Day sheet — {date}</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Staff</TableHead>
                <TableHead>Shift</TableHead>
                <TableHead>In</TableHead>
                <TableHead>Out</TableHead>
                <TableHead className="text-right">Worked</TableHead>
                <TableHead className="text-right">OT</TableHead>
                <TableHead className="text-right">Late</TableHead>
                <TableHead>Status</TableHead>
                {canManage ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {day.rows.map((row) => (
                <TableRow key={row.employee.id}>
                  <TableCell>
                    <p className="text-sm font-medium">
                      {row.employee.user?.name ?? row.employee.designation}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">{row.employee.code}</p>
                  </TableCell>
                  <TableCell className="text-sm">
                    {shiftOptions.find((shift) => shift.id === row.employee.defaultShiftId)?.label ??
                      "—"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {row.record?.checkInAt
                      ? row.record.checkInAt.toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: context.organization?.timezone ?? "Asia/Kolkata",
                        })
                      : "—"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {row.record?.checkOutAt
                      ? row.record.checkOutAt.toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: context.organization?.timezone ?? "Asia/Kolkata",
                        })
                      : "—"}
                  </TableCell>
                  <TableCell className="text-right text-sm">
                    {row.record ? `${Math.round(row.record.workedMinutes / 6) / 10} h` : "—"}
                  </TableCell>
                  <TableCell className="text-right text-sm">
                    {row.record?.overtimeMinutes ? `${row.record.overtimeMinutes} m` : "—"}
                  </TableCell>
                  <TableCell className="text-right text-sm">
                    {row.record?.lateMinutes ? `${row.record.lateMinutes} m` : "—"}
                  </TableCell>
                  <TableCell>
                    <AttendanceBadge status={row.record?.status} />
                  </TableCell>
                  {canManage ? (
                    <TableCell className="text-right">
                      <MarkAttendanceDialog
                        employeeId={row.employee.id}
                        employeeLabel={row.employee.user?.name ?? row.employee.code}
                        date={date}
                        shifts={shiftOptions}
                        trigger={
                          <Button size="xs" variant="outline">
                            Mark
                          </Button>
                        }
                      />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle className="text-base">Month to date — {period}</CardTitle>
          <form action="/hr/attendance" className="flex items-end gap-2">
            <Input type="month" name="period" defaultValue={period} className="h-8 w-40" />
            <Button type="submit" size="sm" variant="outline">
              Show month
            </Button>
          </form>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Staff</TableHead>
                <TableHead>Department</TableHead>
                <TableHead className="text-right">Marked</TableHead>
                <TableHead className="text-right">Present</TableHead>
                <TableHead className="text-right">Leave</TableHead>
                <TableHead className="text-right">Absent</TableHead>
                <TableHead className="text-right">LOP</TableHead>
                <TableHead className="text-right">OT</TableHead>
                <TableHead className="text-right">Attendance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {month.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-8 text-center text-sm text-muted-foreground">
                    Nothing marked in {period} yet.
                  </TableCell>
                </TableRow>
              ) : (
                month.map((row) => (
                  <TableRow key={row.employee.id}>
                    <TableCell>
                      <p className="text-sm font-medium">
                        {row.employee.user?.name ?? row.employee.designation}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">{row.employee.code}</p>
                    </TableCell>
                    <TableCell className="text-sm">{row.employee.department?.name ?? "—"}</TableCell>
                    <TableCell className="text-right text-sm">{row.summary.marked}</TableCell>
                    <TableCell className="text-right text-sm">
                      {row.summary.presentDays}
                    </TableCell>
                    <TableCell className="text-right text-sm">{row.summary.leaveDays}</TableCell>
                    <TableCell className="text-right text-sm">{row.summary.absentDays}</TableCell>
                    <TableCell className="text-right text-sm">{row.summary.lopDays}</TableCell>
                    <TableCell className="text-right text-sm">
                      {Math.round(row.summary.overtimeMinutes / 6) / 10} h
                    </TableCell>
                    <TableCell className="text-right text-sm">{row.summary.attendanceRate}%</TableCell>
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

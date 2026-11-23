import type { Metadata } from "next"
import { CalendarCheck2, Clock, UserMinus, Users } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { MarkAttendanceDialog } from "@/components/hr/hr-forms"
import { BulkAttendanceDialog } from "@/components/hr/bulk-attendance-dialog"
import { AttendanceBadge } from "@/components/hr/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getAttendanceDay,
  getAttendanceMonth,
  listShifts,
} from "@/lib/queries/hr"
import { formatMinutes } from "@/lib/time/zone"
import { todayISO } from "@/lib/time/zone"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Attendance" }
export const dynamic = "force-dynamic"

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; period?: string }>
}) {
  const context = await requirePermission("hr:read", {
    nextPath: "/hr/attendance",
  })
  const params = await searchParams

  const date =
    params.date ?? todayISO(context.organization?.timezone ?? "Asia/Kolkata")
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
          <div className="flex flex-wrap items-end gap-2">
          <form action="/hr/attendance" className="flex items-end gap-2">
            <Input
              type="date"
              name="date"
              defaultValue={date}
              className="h-8 w-40"
            />
            <Button type="submit" size="sm" variant="outline">
              Show day
            </Button>
          </form>
          {canManage ? (
            <BulkAttendanceDialog
              date={date}
              people={day.rows
                .filter((row) => !row.record)
                .map((row) => ({
                  employeeId: row.employee.id,
                  label: row.employee.user?.name ?? row.employee.code,
                  detail: row.employee.code,
                  shiftId: row.employee.defaultShiftId ?? null,
                }))}
            />
          ) : null}
          </div>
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
          <DataGrid
            bare
            columns={[
              { id: "staff", header: "Staff" },
              { id: "shift", header: "Shift" },
              { id: "in", header: "In" },
              { id: "out", header: "Out" },
              { id: "worked", header: "Worked", align: "right" },
              { id: "ot", header: "OT", align: "right" },
              { id: "late", header: "Late", align: "right" },
              { id: "status", header: "Status" },
              { id: "actions", header: "", align: "right", sortable: false },
            ]}
            rows={day.rows.map((row) => ({
              id: String(row.employee.id),
              cells: {
                staff: (
                  <>
                    <p className="text-sm font-medium">
                      {row.employee.user?.name ?? row.employee.designation}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {row.employee.code}
                    </p>
                  </>
                ),
                shift: (
                  <>
                    {shiftOptions.find(
                      (shift) => shift.id === row.employee.defaultShiftId
                    )?.label ?? "—"}
                  </>
                ),
                in: (
                  <>
                    {row.record?.checkInAt
                      ? row.record.checkInAt.toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone:
                            context.organization?.timezone ?? "Asia/Kolkata",
                        })
                      : "—"}
                  </>
                ),
                out: (
                  <>
                    {row.record?.checkOutAt
                      ? row.record.checkOutAt.toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone:
                            context.organization?.timezone ?? "Asia/Kolkata",
                        })
                      : "—"}
                  </>
                ),
                worked: (
                  <>
                    {row.record
                      ? `${Math.round(row.record.workedMinutes / 6) / 10} h`
                      : "—"}
                  </>
                ),
                ot: (
                  <>
                    {row.record?.overtimeMinutes
                      ? `${row.record.overtimeMinutes} m`
                      : "—"}
                  </>
                ),
                late: (
                  <>
                    {row.record?.lateMinutes
                      ? `${row.record.lateMinutes} m`
                      : "—"}
                  </>
                ),
                status: (
                  <>
                    <AttendanceBadge status={row.record?.status} />
                  </>
                ),
                actions: (
                  <>
                    <MarkAttendanceDialog
                      employeeId={row.employee.id}
                      employeeLabel={
                        row.employee.user?.name ?? row.employee.code
                      }
                      date={date}
                      shifts={shiftOptions}
                      trigger={
                        <Button size="xs" variant="outline">
                          Mark
                        </Button>
                      }
                    />
                  </>
                ),
              },
            }))}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle className="text-base">Month to date — {period}</CardTitle>
          <form action="/hr/attendance" className="flex items-end gap-2">
            <Input
              type="month"
              name="period"
              defaultValue={period}
              className="h-8 w-40"
            />
            <Button type="submit" size="sm" variant="outline">
              Show month
            </Button>
          </form>
        </CardHeader>
        <CardContent className="px-0">
          <DataGrid
            bare
            columns={[
              { id: "staff", header: "Staff" },
              { id: "department", header: "Department" },
              { id: "marked", header: "Marked", align: "right" },
              { id: "present", header: "Present", align: "right" },
              { id: "leave", header: "Leave", align: "right" },
              { id: "absent", header: "Absent", align: "right" },
              { id: "lop", header: "LOP", align: "right" },
              { id: "ot", header: "OT", align: "right" },
              { id: "attendance", header: "Attendance", align: "right" },
            ]}
            rows={month.map((row) => ({
              id: String(row.employee.id),
              cells: {
                staff: (
                  <>
                    <p className="text-sm font-medium">
                      {row.employee.user?.name ?? row.employee.designation}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {row.employee.code}
                    </p>
                  </>
                ),
                department: <>{row.employee.department?.name ?? "—"}</>,
                marked: <>{row.summary.marked}</>,
                present: <>{row.summary.presentDays}</>,
                leave: <>{row.summary.leaveDays}</>,
                absent: <>{row.summary.absentDays}</>,
                lop: <>{row.summary.lopDays}</>,
                ot: <>{Math.round(row.summary.overtimeMinutes / 6) / 10} h</>,
                attendance: <>{row.summary.attendanceRate}%</>,
              },
            }))}
            emptyState={<>Nothing marked in {period} yet.</>}
          />
        </CardContent>
      </Card>
    </div>
  )
}

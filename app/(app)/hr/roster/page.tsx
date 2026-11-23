import type { Metadata } from "next"
import { CalendarDays, MoonStar, Users } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { RosterDialog, ShiftDialog } from "@/components/hr/hr-forms"
import { CancelRosterEntryButton } from "@/components/hr/roster-entry-cancel"
import { NightShiftPill } from "@/components/hr/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getRosterBoard,
  listDepartmentsForHr,
  listEmployeeOptions,
} from "@/lib/queries/hr"
import { formatMinutes, todayISO } from "@/lib/time/zone"

export const metadata: Metadata = { title: "Duty roster" }
export const dynamic = "force-dynamic"

export default async function RosterPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>
}) {
  const context = await requirePermission("hr:read", { nextPath: "/hr/roster" })
  const params = await searchParams

  const timezone = context.organization?.timezone ?? "Asia/Kolkata"
  const from = params.from ?? todayISO(timezone)

  const [board, employees, departments] = await Promise.all([
    getRosterBoard(context, from),
    listEmployeeOptions(context),
    listDepartmentsForHr(context),
  ])

  const canManage = context.can("hr:manage")
  const shiftOptions = board.shifts.map((shift) => ({
    id: shift.id,
    label: `${shift.name} (${formatMinutes(shift.startMinute)}–${formatMinutes(shift.endMinute)})`,
    startMinute: shift.startMinute,
    endMinute: shift.endMinute,
    breakMinutes: shift.breakMinutes,
  }))
  const nightShifts = board.shifts.filter((shift) => shift.isNight).length
  const uncoveredDays = board.days.filter((day) => day.entries.length === 0).length

  return (
    <div className="space-y-4">
      <PageHeader
        title="Duty roster"
        description="Seven days of who is on which shift. One duty per person per day — assignment replaces, never stacks."
        icon={CalendarDays}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Staff", href: "/hr" },
          { label: "Roster" },
        ]}
        actions={
          <>
            <form action="/hr/roster" className="flex items-end gap-2">
              <Input type="date" name="from" defaultValue={from} className="h-8 w-40" />
              <Button type="submit" size="sm" variant="outline">
                Show week
              </Button>
            </form>
            {canManage ? (
              <>
                <ShiftDialog />
                <RosterDialog
                  employees={employees.map((employee) => ({
                    id: employee.id,
                    label: `${employee.user?.name ?? employee.code} — ${employee.designation}`,
                  }))}
                  shifts={shiftOptions}
                  departments={departments.map((department) => ({
                    id: department.id,
                    label: department.name,
                  }))}
                />
              </>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Duties posted"
          value={board.totalEntries}
          icon={CalendarDays}
          hint={`Week from ${from}`}
        />
        <StatCard
          label="Active staff"
          value={board.activeEmployees}
          icon={Users}
          hint="People the roster can draw on"
        />
        <StatCard
          label="Shifts defined"
          value={board.shifts.length}
          icon={CalendarDays}
          hint={`${nightShifts} night shift(s)`}
        />
        <StatCard
          label="Empty days"
          value={uncoveredDays}
          icon={MoonStar}
          hint="Days in this week with no duty at all"
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-7">
        {board.days.map((day) => (
          <Card key={day.iso} className="overflow-hidden">
            <CardHeader className="border-b bg-muted/40 px-3 py-2">
              <CardTitle className="flex items-center justify-between text-xs font-medium">
                <span>{day.label}</span>
                <span className="text-muted-foreground">{day.entries.length}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 px-3 py-2">
              {day.entries.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nobody rostered</p>
              ) : (
                day.entries.map((entry) => (
                  <div key={entry.id} className="rounded border px-2 py-1.5 text-xs">
                    <div className="flex items-start justify-between gap-1">
                      <p className="min-w-0 truncate font-medium">
                        {entry.employee.user?.name ?? entry.employee.code}
                      </p>
                      {canManage ? (
                        <CancelRosterEntryButton
                          entryId={entry.id}
                          label={`${entry.employee.user?.name ?? entry.employee.code} · ${entry.shift.code} on ${day.label}`}
                        />
                      ) : null}
                    </div>
                    <p className="text-muted-foreground">
                      {entry.shift.code} · {formatMinutes(entry.shift.startMinute)}–
                      {formatMinutes(entry.shift.endMinute)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {entry.employee.department?.name ?? entry.employee.designation}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Shifts</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <div className="grid gap-2 px-4 pb-2 sm:grid-cols-2 lg:grid-cols-4">
            {board.shifts.map((shift) => (
              <div key={shift.id} className="rounded-lg border p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{shift.name}</span>
                  {shift.isNight ? <NightShiftPill /> : null}
                </div>
                <p className="font-mono text-xs text-muted-foreground">
                  {shift.code} · {formatMinutes(shift.startMinute)}–{formatMinutes(shift.endMinute)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Break {shift.breakMinutes} min · grace {shift.graceMinutes} min
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

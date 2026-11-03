import type { Metadata } from "next"
import Link from "next/link"
import { CalendarDays, Scissors, Timer, TriangleAlert } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  SurgeryStatusBadge,
  UrgencyBadge,
} from "@/components/criticalcare/status-badges"
import { ScheduleSurgeryDialog } from "@/components/ot/ot-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { getOtSchedule, getOtStats, listOtStaff } from "@/lib/queries/ot"
import { listLiveAdmissions } from "@/lib/queries/nursing"
import { listPatients } from "@/lib/queries/patients"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Operation theatre" }
export const dynamic = "force-dynamic"

const isoDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`

export default async function OperationTheatrePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>
}) {
  const context = await requirePermission("ot:read", { nextPath: "/ot" })
  const params = await searchParams
  const today = isoDay(new Date())
  const dateISO = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? "") ? params.date! : today

  const [schedule, stats, staff, patients, admissions] = await Promise.all([
    getOtSchedule(context, { dateISO }),
    getOtStats(context),
    listOtStaff(context),
    listPatients(context, { page: 1, pageSize: 200, sort: "firstName", dir: "asc" }),
    listLiveAdmissions(context),
  ])

  const canSchedule = context.permissions.includes("ot:schedule")
  const prev = new Date(`${dateISO}T00:00:00`)
  prev.setDate(prev.getDate() - 1)
  const next = new Date(`${dateISO}T00:00:00`)
  next.setDate(next.getDate() + 1)

  const byTheatre = new Map<string, typeof schedule.rows>()
  for (const row of schedule.rows) {
    const key = row.theatre?.id ?? "unassigned"
    byTheatre.set(key, [...(byTheatre.get(key) ?? []), row])
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Operation theatre"
        description="The day's list by theatre, the cases that have slipped, and the minutes each theatre is actually booked for."
        icon={Scissors}
        breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Theatre" }]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/ot/theatres">Theatres</Link>
            </Button>
            {canSchedule ? (
              <ScheduleSurgeryDialog
                patients={patients.rows}
                theatres={schedule.theatres}
                surgeons={staff.surgeons}
                nurses={staff.nurses}
                admissions={admissions}
                defaultDate={dateISO}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Cases today"
          value={schedule.counts.total}
          icon={Scissors}
          hint={`${schedule.counts.completed} completed · ${schedule.counts.inProgress} in theatre`}
        />
        <StatCard
          label="In theatre now"
          value={schedule.counts.inProgress}
          icon={Timer}
          hint={`${schedule.counts.scheduled} still to start`}
        />
        <StatCard
          label="Running late"
          value={schedule.counts.late}
          icon={TriangleAlert}
          hint="planned start passed, not started"
        />
        <StatCard
          label="Booked next 7 days"
          value={stats.week}
          icon={CalendarDays}
          hint={`${stats.available} theatres available`}
        />
      </div>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-sm">
            {formatDate(new Date(`${dateISO}T00:00:00`))}
          </CardTitle>
          <form className="flex items-center gap-1.5" action="/ot">
            <Input type="date" name="date" defaultValue={dateISO} className="h-8 w-36" />
            <Button size="xs" type="submit" variant="outline">
              Go
            </Button>
            <Button asChild size="xs" variant="ghost">
              <Link href={`/ot?date=${isoDay(prev)}`}>‹</Link>
            </Button>
            <Button asChild size="xs" variant="ghost">
              <Link href="/ot">Today</Link>
            </Button>
            <Button asChild size="xs" variant="ghost">
              <Link href={`/ot?date=${isoDay(next)}`}>›</Link>
            </Button>
          </form>
        </CardHeader>
        <CardContent className="space-y-4">
          {schedule.rows.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">
              Nothing booked for this day.
            </p>
          ) : (
            <div className="space-y-4">
              {[...byTheatre.entries()].map(([theatreId, rows]) => {
                const theatre = schedule.theatres.find((item) => item.id === theatreId)
                const booked = rows.reduce((sum, row) => sum + (row.estimatedMinutes ?? 60), 0)
                return (
                  <div key={theatreId} className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium">
                        {theatre ? `${theatre.code} · ${theatre.name}` : "Unassigned"}
                        {theatre ? (
                          <span
                            className={cn(
                              "ml-2 rounded px-1 text-[10px] font-normal",
                              theatre.status === "AVAILABLE"
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                : "bg-muted text-muted-foreground"
                            )}
                          >
                            {theatre.status.toLowerCase().replace(/_/g, " ")}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-muted-foreground text-[10px]">
                        {booked} min booked
                      </p>
                    </div>
                    <div className="divide-y rounded-md border">
                      {rows.map((row) => (
                        <div key={row.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                          <div className="w-14 shrink-0 text-[11px] tabular-nums">
                            {row.plannedStart.toLocaleTimeString("en-IN", {
                              hour: "2-digit",
                              minute: "2-digit",
                              hour12: false,
                            })}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <Link
                                href={`/ot/${row.id}`}
                                className="truncate text-sm font-medium hover:underline"
                              >
                                {row.procedureName}
                              </Link>
                              <UrgencyBadge urgency={row.urgency} />
                              {row.late ? (
                                <span className="text-destructive text-[10px] font-medium">late</span>
                              ) : null}
                            </div>
                            <p className="text-muted-foreground truncate text-[11px]">
                              {row.patient.firstName} {row.patient.lastName} ·{" "}
                              <span className="font-mono">{row.caseNo}</span>
                              {row.surgeon ? ` · ${row.surgeon.name}` : ""}
                            </p>
                          </div>
                          <div className="hidden w-24 shrink-0 text-[11px] sm:block">
                            {row.anaesthesiaType ? row.anaesthesiaType.toLowerCase() : "—"}
                            {row.anaesthesiaType ? "" : ""}
                          </div>
                          <div className="w-24 shrink-0 text-right">
                            <SurgeryStatusBadge status={row.status} />
                          </div>
                          <div className="w-14 shrink-0 text-right text-[10px] text-muted-foreground">
                            {row.estimatedMinutes ?? 60}m
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Theatre utilisation</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span>
              {schedule.utilisation.bookedMinutes} of {schedule.utilisation.availableMinutes} open
              theatre minutes booked
            </span>
            <span className="tabular-nums">{schedule.utilisation.percent}%</span>
          </div>
          <div className="bg-muted h-1.5 overflow-hidden rounded">
            <div
              className={cn(
                "h-full",
                schedule.utilisation.percent > 85 ? "bg-destructive" : "bg-primary"
              )}
              style={{ width: `${Math.min(100, schedule.utilisation.percent)}%` }}
            />
          </div>
          <p className="text-muted-foreground text-[10px]">
            Measured over twelve open hours per active theatre. Anything above 85% is a list that
            will run late.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

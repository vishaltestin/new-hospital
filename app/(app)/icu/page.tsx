import type { Metadata } from "next"
import Link from "next/link"
import { Activity, BedDouble, HeartPulse, TriangleAlert, Wind } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { CareLevelBadge, EwsBadge } from "@/components/criticalcare/status-badges"
import { ChartObservationDialog, StartCriticalCareDialog } from "@/components/icu/icu-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { getIcuBoard, getIcuStats, listIcuBeds } from "@/lib/queries/icu"
import { listLiveAdmissions } from "@/lib/queries/nursing"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Critical care" }
export const dynamic = "force-dynamic"

export default async function IcuPage() {
  const context = await requirePermission("icu:read", { nextPath: "/icu" })

  const [board, stats, beds, admissions] = await Promise.all([
    getIcuBoard(context),
    getIcuStats(context),
    listIcuBeds(context),
    listLiveAdmissions(context),
  ])

  const canManage = context.permissions.includes("icu:manage")

  return (
    <div className="space-y-4">
      <PageHeader
        title="Critical care"
        description="Every open ICU and HDU stay, the last set of observations and the patients whose scores are moving the wrong way."
        icon={HeartPulse}
        breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Critical care" }]}
        actions={
          canManage ? (
            <StartCriticalCareDialog admissions={admissions} beds={beds} />
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Open stays"
          value={stats.open}
          icon={BedDouble}
          hint={`${board.counts.icu} ICU · ${board.counts.hdu} HDU`}
        />
        <StatCard
          label="Occupancy"
          value={`${stats.occupancy}%`}
          icon={Activity}
          hint={`${stats.occupied} of ${stats.beds} critical-care beds`}
        />
        <StatCard
          label="Ventilated"
          value={board.counts.ventilated}
          icon={Wind}
          hint={`${board.counts.escalating} need escalation`}
        />
        <StatCard
          label="Turnover today"
          value={`${stats.startedToday}/${stats.closedToday}`}
          icon={TriangleAlert}
          hint="admitted / discharged from the unit"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm">Unit board</CardTitle>
            <span className="text-muted-foreground text-[11px]">longest stay first</span>
          </CardHeader>
          <CardContent className="p-0">
            {board.rows.length === 0 ? (
              <p className="text-muted-foreground p-6 text-center text-sm">
                The unit is empty. Move a deteriorating inpatient into critical care to start a
                stay.
              </p>
            ) : (
              <div className="divide-y">
                {board.rows.map((row) => (
                  <div
                    key={row.id}
                    className={cn(
                      "flex flex-wrap items-center gap-3 px-4 py-2.5",
                      row.escalate && "bg-destructive/5"
                    )}
                  >
                    <div className="w-20 shrink-0 space-y-1">
                      <CareLevelBadge level={row.level} />
                      <p className="text-muted-foreground text-[10px]">
                        {row.bed ? `${row.bed.ward.name} · ${row.bed.code}` : "no bed"}
                      </p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/icu/${row.id}`}
                          className="truncate text-sm font-medium hover:underline"
                        >
                          {row.patient.firstName} {row.patient.lastName}
                        </Link>
                        {row.ventilated ? (
                          <Wind className="text-muted-foreground size-3" aria-label="ventilated" />
                        ) : null}
                      </div>
                      <p className="text-muted-foreground truncate text-[11px]">
                        <span className="font-mono">{row.patient.mrn}</span> · {row.reason}
                      </p>
                    </div>
                    <div className="hidden w-28 shrink-0 text-[11px] sm:block">
                      {row.lastObservation ? (
                        <>
                          <p>
                            {row.lastObservation.pulse ?? "—"} bpm ·{" "}
                            {row.lastObservation.spo2 ?? "—"}% · GCS{" "}
                            {row.lastObservation.gcsTotal ?? "—"}
                          </p>
                          <p className="text-muted-foreground text-[10px]">
                            {formatRelative(row.lastObservation.recordedAt)}
                          </p>
                        </>
                      ) : (
                        <p className="text-muted-foreground">nothing charted</p>
                      )}
                    </div>
                    <div className="w-24 shrink-0 text-right">
                      <EwsBadge score={row.warning?.score ?? null} band={row.warning?.band} />
                      <p className="text-muted-foreground mt-0.5 text-[10px]">
                        {row.hoursInUnit}h in unit
                      </p>
                    </div>
                    <div className="shrink-0">
                      {canManage ? (
                        <ChartObservationDialog stayId={row.id} />
                      ) : (
                        <Button asChild size="xs" variant="ghost">
                          <Link href={`/icu/${row.id}`}>Open</Link>
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Beds</CardTitle>
            </CardHeader>
            <CardContent className="max-h-80 space-y-1 overflow-y-auto">
              {beds.length === 0 ? (
                <p className="text-muted-foreground text-[11px]">
                  No ICU or HDU beds configured. Add beds to an ICU ward in Wards.
                </p>
              ) : (
                beds.map((bed) => (
                  <div key={bed.id} className="flex items-center justify-between text-[11px]">
                    <span className="truncate">
                      {bed.ward.name} · {bed.code}
                    </span>
                    <span
                      className={cn(
                        "rounded px-1",
                        bed.status === "AVAILABLE"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                          : bed.status === "CLEANING"
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                            : "bg-muted text-muted-foreground"
                      )}
                    >
                      {bed.status.toLowerCase()}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">How the unit is scored</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground space-y-2 text-[11px]">
              <p>
                Each charted observation gets a NEWS-style aggregate. Five or more, or any single
                parameter at three, is a red flag — that patient moves to the top of the round.
              </p>
              <p>GCS is summed from eye, verbal and motor; eight or below is severe.</p>
              <p>
                Bed charges accrue per night from the stay&apos;s daily charge, keyed to the night so
                a re-run cannot double-bill.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

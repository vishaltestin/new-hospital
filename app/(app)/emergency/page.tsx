import type { Metadata } from "next"
import Link from "next/link"
import {
  Activity,
  Ambulance,
  BedDouble,
  ClipboardList,
  Clock,
  Siren,
  TriangleAlert,
} from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DispositionBadge,
  ErStatusBadge,
  TriageBadge,
} from "@/components/criticalcare/status-badges"
import { RegisterErDialog, TriageDialog } from "@/components/emergency/er-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { getErAcuityMix, getErBoard, getErStats, listErBays, listErVisits } from "@/lib/queries/emergency"
import { listPatients } from "@/lib/queries/patients"
import { formatRelative } from "@/lib/format"
import { TRIAGE_LABELS } from "@/lib/criticalcare/rules"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Emergency" }
export const dynamic = "force-dynamic"

export default async function EmergencyPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string }>
}) {
  const context = await requirePermission("emergency:read", { nextPath: "/emergency" })
  const params = await searchParams
  const scope = params.scope === "closed" ? "closed" : "live"

  const [board, stats, bays, acuity, patients, closedRows] = await Promise.all([
    getErBoard(context),
    getErStats(context),
    listErBays(context),
    getErAcuityMix(context),
    listPatients(context, { page: 1, pageSize: 200, sort: "firstName", dir: "asc" }),
    scope === "closed" ? listErVisits(context, { scope: "closed" }) : Promise.resolve([]),
  ])

  const freeBays = bays.filter((bay) => bay.status === "AVAILABLE").length
  const canRegister = context.permissions.includes("emergency:register")
  const canTriage = context.permissions.includes("emergency:triage")

  return (
    <div className="space-y-4">
      <PageHeader
        title="Emergency"
        description="Who is in the department, how sick they are, how long they have waited — and what happened to everyone who has already left."
        icon={Siren}
        breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Emergency" }]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href={scope === "closed" ? "/emergency" : "/emergency?scope=closed"}>
                <ClipboardList /> {scope === "closed" ? "Live board" : "Closed today"}
              </Link>
            </Button>
            {canRegister ? (
              <RegisterErDialog patients={patients.rows} bays={bays} />
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="In the department"
          value={board.counts.total}
          icon={Siren}
          hint={`${board.counts.critical} critical · ${board.counts.untriaged} untriaged`}
        />
        <StatCard
          label="Arrived today"
          value={stats.today}
          icon={Ambulance}
          hint={`${stats.admitted} admitted from ER`}
        />
        <StatCard
          label="Beyond triage target"
          value={board.counts.breached}
          icon={TriangleAlert}
          hint="Waiting longer than the ESI target"
        />
        <StatCard
          label="Free bays"
          value={freeBays}
          icon={BedDouble}
          hint={`${bays.length} bays in the department`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm">
              {scope === "closed" ? "Disposed today" : "Sickest first"}
            </CardTitle>
            <span className="text-muted-foreground text-[11px]">
              {scope === "closed" ? "yesterday included" : "ESI order, then arrival"}
            </span>
          </CardHeader>
          <CardContent className="p-0">
            {scope === "closed" ? (
              <ClosedTable rows={closedRows} />
            ) : board.rows.length === 0 ? (
              <p className="text-muted-foreground p-6 text-center text-sm">
                The department is empty. Register an arrival when the next patient walks in.
              </p>
            ) : (
              <div className="divide-y">
                {board.rows.map((row) => (
                  <div key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                    <div className="w-12 shrink-0">
                      <TriageBadge level={row.triageLevel} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/emergency/${row.id}`}
                          className="truncate text-sm font-medium hover:underline"
                        >
                          {row.patient.firstName} {row.patient.lastName}
                        </Link>
                        {row.isMlc ? (
                          <span className="bg-destructive/10 text-destructive rounded px-1 text-[9px] font-semibold">
                            MLC
                          </span>
                        ) : null}
                      </div>
                      <p className="text-muted-foreground truncate text-[11px]">
                        <span className="font-mono">{row.erNo}</span> · {row.patient.mrn} ·{" "}
                        {row.chiefComplaint}
                      </p>
                    </div>
                    <div className="hidden w-32 shrink-0 sm:block">
                      <p className="text-[11px]">{row.bay ? `${row.bay.ward.name} · ${row.bay.code}` : "no bay"}</p>
                      <p className="text-muted-foreground text-[10px]">
                        {row.attending?.name ?? "unassigned"}</p>
                    </div>
                    <div className="w-20 shrink-0 text-right">
                      <p
                        className={cn(
                          "text-[11px] font-medium tabular-nums",
                          (row.beyondTarget ?? 0) > 0 && "text-destructive"
                        )}
                      >
                        {row.waitingMinutes}m
                      </p>
                      <p className="text-muted-foreground text-[10px]">
                        {(row.beyondTarget ?? 0) > 0 ? "over target" : "in target"}
                      </p>
                    </div>
                    <div className="w-24 shrink-0 text-right">
                      <ErStatusBadge status={row.status} />
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {canTriage && !row.triageLevel ? (
                        <TriageDialog visitId={row.id} bays={bays} />
                      ) : (
                        <Button asChild size="xs" variant="ghost">
                          <Link href={`/emergency/${row.id}`}>
                            <Activity /> Open
                          </Link>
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
              <CardTitle className="text-sm">Acuity mix today</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {acuity.length === 0 ? (
                <p className="text-muted-foreground text-[11px]">No attendances yet today.</p>
              ) : (
                acuity.map((entry) => {
                  const max = Math.max(...acuity.map((item) => item.count), 1)
                  return (
                    <div key={entry.level ?? "untriaged"} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span>
                          {entry.level ? TRIAGE_LABELS[entry.level as keyof typeof TRIAGE_LABELS] : "Untriaged"}
                        </span>
                        <span className="tabular-nums">{entry.count}</span>
                      </div>
                      <div className="bg-muted h-1.5 overflow-hidden rounded">
                        <div
                          className="bg-primary h-full"
                          style={{ width: `${(entry.count / max) * 100}%` }}
                        />
                      </div>
                    </div>
                  )
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Bay status</CardTitle>
            </CardHeader>
            <CardContent className="max-h-72 space-y-1 overflow-y-auto">
              {bays.length === 0 ? (
                <p className="text-muted-foreground text-[11px]">
                  No emergency bays configured — add bays to an EMERGENCY ward in Wards.
                </p>
              ) : (
                bays.map((bay) => (
                  <div key={bay.id} className="flex items-center justify-between text-[11px]">
                    <span className="truncate">
                      {bay.ward.name} · {bay.code}
                    </span>
                    <span
                      className={cn(
                        "rounded px-1",
                        bay.status === "AVAILABLE"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {bay.status.toLowerCase()}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Not seen today</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tabular-nums">{stats.leftWithoutBeingSeen}</p>
              <p className="text-muted-foreground text-[11px]">
                Walk-outs are tracked separately so the department can see its own bottlenecks.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function ClosedTable({
  rows,
}: {
  rows: Awaited<ReturnType<typeof listErVisits>>
}) {
  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground p-6 text-center text-sm">
        Nobody has been disposed today yet.
      </p>
    )
  }
  return (
    <div className="divide-y">
      {rows.map((row) => (
        <div key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
          <div className="w-12 shrink-0">
            <TriageBadge level={row.triageLevel} />
          </div>
          <div className="min-w-0 flex-1">
            <Link href={`/emergency/${row.id}`} className="truncate text-sm font-medium hover:underline">
              {row.patient.firstName} {row.patient.lastName}
            </Link>
            <p className="text-muted-foreground truncate text-[11px]">
              <span className="font-mono">{row.erNo}</span> · {row.chiefComplaint}
            </p>
          </div>
          <div className="shrink-0 text-right">
            {row.disposition ? <DispositionBadge disposition={row.disposition} /> : null}
            <p className="text-muted-foreground mt-0.5 flex items-center justify-end gap-1 text-[10px]">
              <Clock className="size-2.5" />
              {row.disposedAt ? formatRelative(row.disposedAt) : formatRelative(row.arrivalAt)}
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}

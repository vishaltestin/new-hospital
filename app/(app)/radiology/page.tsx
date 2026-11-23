import type { Metadata } from "next"
import Link from "next/link"
import { CalendarClock, ScanLine, Siren } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { CriticalAlertList } from "@/components/diagnostics/alert-list"
import {
  CriticalBadge,
  ImagingStatusBadge,
} from "@/components/diagnostics/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getDiagnosticsStats,
  listCriticalAlerts,
  listImagingWorklist,
  type ImagingScope,
} from "@/lib/queries/diagnostics"
import { formatDateTime, formatRelative } from "@/lib/format"
import { MODALITY_LABELS } from "@/lib/validation/diagnostics"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Radiology" }
export const dynamic = "force-dynamic"

const SCOPES: { key: ImagingScope; label: string }[] = [
  { key: "worklist", label: "Worklist" },
  { key: "reported", label: "Reported" },
  { key: "all", label: "All" },
]

export default async function RadiologyPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string; q?: string }>
}) {
  const context = await requirePermission("radiology:read", {
    nextPath: "/radiology",
  })
  const params = await searchParams
  const scope = (SCOPES.find((item) => item.key === params.scope)?.key ??
    "worklist") as ImagingScope

  const [studies, stats, alerts] = await Promise.all([
    listImagingWorklist(context, { scope, q: params.q }),
    getDiagnosticsStats(context),
    listCriticalAlerts(context, { status: "open" }),
  ])

  const requested = studies.filter(
    (study) => study.status === "REQUESTED"
  ).length
  const awaitingReport = studies.filter(
    (study) => study.status === "PERFORMED"
  ).length

  return (
    <div className="space-y-4">
      <PageHeader
        title="Radiology & imaging"
        description="Requests to schedule, studies performed and waiting for a report, and signed reports."
        icon={ScanLine}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Radiology" },
        ]}
        actions={
          context.can("radiology:report") ? (
            <Button asChild size="sm" variant="outline">
              <Link href="/radiology/catalog">
                <ScanLine /> Study catalogue
              </Link>
            </Button>
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Awaiting scheduling"
          value={requested}
          icon={CalendarClock}
          hint="new requests"
        />
        <StatCard
          label="Awaiting report"
          value={awaitingReport}
          icon={ScanLine}
          hint="performed, unreported"
        />
        <StatCard
          label="Reports today"
          value={stats.reportedToday}
          icon={ScanLine}
          hint="signed or drafted"
        />
        <StatCard
          label="Open critical alerts"
          value={stats.openAlerts}
          icon={Siren}
          hint="lab and imaging"
          className={stats.openAlerts > 0 ? "border-destructive/50" : undefined}
        />
      </div>

      {alerts.filter((alert) => Boolean(alert.study)).length > 0 ? (
        <section className="rounded-lg border border-destructive/40 bg-destructive/5 p-3">
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
            <Siren className="size-4 text-destructive" /> Critical imaging
            findings
          </h2>
          <CriticalAlertList
            alerts={alerts.filter((alert) => Boolean(alert.study))}
          />
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        {SCOPES.map((item) => (
          <Button
            key={item.key}
            asChild
            size="xs"
            variant={item.key === scope ? "default" : "outline"}
          >
            <Link href={`/radiology?scope=${item.key}`}>{item.label}</Link>
          </Button>
        ))}
        <form className="ml-auto" action="/radiology">
          <input type="hidden" name="scope" value={scope} />
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Study, order no, UHID or name…"
            className="h-7 w-56 rounded-md border border-input bg-background px-2 text-xs"
          />
        </form>
      </div>

      <DataGrid
        searchable={false}
        columns={[
          { id: "study", header: "Study", wrap: true },
          { id: "patient", header: "Patient" },
          { id: "modality", header: "Modality" },
          { id: "scheduled", header: "Scheduled" },
          { id: "status", header: "Status" },
          { id: "raised", header: "Raised", align: "right" },
        ]}
        rows={studies.map((study) => ({
          id: String(study.id),
          className: "hover:bg-muted/40",
          cells: {
            study: (
              <>
                <Link
                  href={`/radiology/${study.id}`}
                  className="hover:underline"
                >
                  {study.examName}
                </Link>
                <p className="font-mono text-[10px] text-muted-foreground">
                  {study.order.orderNo}
                  {study.bodyPart ? ` · ${study.bodyPart}` : ""}
                </p>
              </>
            ),
            patient: (
              <>
                <Link
                  href={`/patients/${study.order.patient.id}`}
                  className="hover:underline"
                >
                  {study.order.patient.firstName} {study.order.patient.lastName}
                </Link>
                <p className="font-mono text-[10px] text-muted-foreground">
                  {study.order.patient.mrn}
                </p>
              </>
            ),
            modality: (
              <>
                {MODALITY_LABELS[
                  study.modality as keyof typeof MODALITY_LABELS
                ] ?? study.modality}
              </>
            ),
            scheduled: (
              <>
                {study.scheduledFor ? formatDateTime(study.scheduledFor) : "—"}
              </>
            ),
            status: (
              <>
                <div className="flex flex-wrap items-center gap-1">
                  <ImagingStatusBadge status={study.status} />
                  {study.isCritical ? <CriticalBadge /> : null}
                  {study.order.priority !== "ROUTINE" ? (
                    <span className="text-[10px] font-medium text-destructive">
                      {study.order.priority}
                    </span>
                  ) : null}
                </div>
              </>
            ),
            raised: <>{formatRelative(study.order.orderedAt)}</>,
          },
        }))}
        emptyState="Nothing in this bucket."
      />
    </div>
  )
}

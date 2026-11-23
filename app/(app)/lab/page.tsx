import type { Metadata } from "next"
import Link from "next/link"
import { Clock, FlaskConical, Inbox, ShieldCheck, Siren } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { CriticalAlertList } from "@/components/diagnostics/alert-list"
import {
  CriticalBadge,
  LabStatusBadge,
  SampleStatusBadge,
} from "@/components/diagnostics/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getDiagnosticsStats,
  listCriticalAlerts,
  listLabWorklist,
  type LabScope,
} from "@/lib/queries/diagnostics"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Laboratory" }
export const dynamic = "force-dynamic"

const SCOPES: { key: LabScope; label: string }[] = [
  { key: "pending", label: "In the lab" },
  { key: "resulted", label: "Awaiting verification" },
  { key: "verified", label: "Verified" },
  { key: "today", label: "Ordered today" },
  { key: "all", label: "All" },
]

export default async function LabPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string; q?: string }>
}) {
  const context = await requirePermission("lab:read", { nextPath: "/lab" })
  const params = await searchParams
  const scope = (SCOPES.find((item) => item.key === params.scope)?.key ??
    "pending") as LabScope

  const [worklist, stats, alerts] = await Promise.all([
    listLabWorklist(context, { scope, q: params.q }),
    getDiagnosticsStats(context),
    listCriticalAlerts(context, { status: "open" }),
  ])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Laboratory"
        description="Specimens waiting to be collected, results waiting to be entered, and reports waiting for a signature."
        icon={FlaskConical}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Laboratory" },
        ]}
        actions={
          context.can("lab:verify") ? (
            <Button asChild size="sm" variant="outline">
              <Link href="/lab/catalog">
                <FlaskConical /> Test catalogue
              </Link>
            </Button>
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Awaiting sample"
          value={stats.awaitingSample}
          hint="orders with no specimen yet"
          icon={Inbox}
        />
        <StatCard
          label="Awaiting result"
          value={stats.awaitingResult}
          hint="analytes on the bench"
          icon={Clock}
        />
        <StatCard
          label="Awaiting verification"
          value={stats.awaitingVerification}
          hint="entered, not signed out"
          icon={ShieldCheck}
        />
        <StatCard
          label="Open critical alerts"
          value={stats.openAlerts}
          hint={`${stats.criticalAlertsToday} raised today`}
          icon={Siren}
          className={cn(stats.openAlerts > 0 && "border-destructive/50")}
        />
      </div>

      {alerts.length > 0 ? (
        <section className="rounded-lg border border-destructive/40 bg-destructive/5 p-3">
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
            <Siren className="size-4 text-destructive" />
            Critical results needing a call-back
          </h2>
          <CriticalAlertList alerts={alerts} />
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
            <Link href={`/lab?scope=${item.key}`}>{item.label}</Link>
          </Button>
        ))}
        <form className="ml-auto" action="/lab">
          <input type="hidden" name="scope" value={scope} />
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Order no, UHID or name…"
            className="h-7 w-56 rounded-md border border-input bg-background px-2 text-xs"
          />
        </form>
      </div>

      <DataGrid
        searchable={false}
        columns={[
          { id: "order", header: "Order" },
          { id: "patient", header: "Patient" },
          { id: "tests", header: "Tests" },
          { id: "sample", header: "Sample" },
          { id: "progress", header: "Progress" },
          { id: "status", header: "Status" },
          { id: "ordered", header: "Ordered", align: "right" },
        ]}
        rows={worklist.rows.map((row) => ({
          id: String(row.id),
          className: "hover:bg-muted/40",
          cells: {
            order: (
              <>
                <Link
                  href={`/lab/${row.id}`}
                  className="font-mono text-[11px] hover:underline"
                >
                  {row.orderNo}
                </Link>
                <p className="text-muted-foreground">{row.summary}</p>
              </>
            ),
            patient: (
              <>
                <Link
                  href={`/patients/${row.patient.id}`}
                  className="hover:underline"
                >
                  {row.patient.name}
                </Link>
                <p className="font-mono text-[10px] text-muted-foreground">
                  {row.patient.mrn}
                </p>
              </>
            ),
            tests: (
              <>
                <div className="flex flex-wrap gap-1">
                  {row.items.slice(0, 4).map((item, index) => (
                    <span
                      key={`${row.id}-${index}`}
                      className={cn(
                        "inline-block size-1.5 rounded-full",
                        item.status === "VERIFIED"
                          ? "bg-emerald-500"
                          : item.status === "RESULTED"
                            ? "bg-violet-500"
                            : item.status === "CANCELLED"
                              ? "bg-muted-foreground/40"
                              : "bg-amber-500"
                      )}
                      title={item.status}
                    />
                  ))}
                  <span className="ml-1 text-muted-foreground">
                    {row.items.length}
                  </span>
                </div>
              </>
            ),
            sample: (
              <>
                {row.sample ? (
                  <div className="space-y-0.5">
                    <span className="font-mono text-[10px]">
                      {row.sample.sampleNo}
                    </span>
                    <SampleStatusBadge status={row.sample.status} />
                  </div>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </>
            ),
            progress: (
              <>
                <span className="text-muted-foreground">
                  {row.progress.label}
                </span>
                {row.criticalCount > 0 ? (
                  <div className="mt-0.5">
                    <CriticalBadge label={`${row.criticalCount} critical`} />
                  </div>
                ) : null}
              </>
            ),
            status: (
              <>
                <LabStatusBadge status={row.status} />
                {row.priority !== "ROUTINE" ? (
                  <p className="mt-0.5 text-[10px] font-medium text-destructive">
                    {row.priority}
                  </p>
                ) : null}
              </>
            ),
            ordered: <>{formatRelative(row.orderedAt)}</>,
          },
        }))}
        emptyState="Nothing in this bucket."
      />

      <p className="text-[11px] text-muted-foreground">
        {worklist.rows.length} of {worklist.total} order
        {worklist.total === 1 ? "" : "s"} shown. Results become visible on the
        patient chart only after verification.
      </p>
    </div>
  )
}

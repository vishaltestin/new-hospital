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
  const scope = (SCOPES.find((item) => item.key === params.scope)?.key ?? "pending") as LabScope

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
        <section className="border-destructive/40 bg-destructive/5 rounded-lg border p-3">
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
            <Siren className="text-destructive size-4" />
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
            className="border-input bg-background h-7 w-56 rounded-md border px-2 text-xs"
          />
        </form>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Order</th>
              <th className="px-3 py-2 text-left font-medium">Patient</th>
              <th className="px-3 py-2 text-left font-medium">Tests</th>
              <th className="px-3 py-2 text-left font-medium">Sample</th>
              <th className="px-3 py-2 text-left font-medium">Progress</th>
              <th className="px-3 py-2 text-left font-medium">Status</th>
              <th className="px-3 py-2 text-right font-medium">Ordered</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {worklist.rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-muted-foreground px-3 py-10 text-center">
                  Nothing in this bucket.
                </td>
              </tr>
            ) : (
              worklist.rows.map((row) => (
                <tr key={row.id} className="hover:bg-muted/40">
                  <td className="px-3 py-2">
                    <Link href={`/lab/${row.id}`} className="font-mono text-[11px] hover:underline">
                      {row.orderNo}
                    </Link>
                    <p className="text-muted-foreground">{row.summary}</p>
                  </td>
                  <td className="px-3 py-2">
                    <Link href={`/patients/${row.patient.id}`} className="hover:underline">
                      {row.patient.name}
                    </Link>
                    <p className="text-muted-foreground font-mono text-[10px]">{row.patient.mrn}</p>
                  </td>
                  <td className="px-3 py-2">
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
                      <span className="text-muted-foreground ml-1">{row.items.length}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    {row.sample ? (
                      <div className="space-y-0.5">
                        <span className="font-mono text-[10px]">{row.sample.sampleNo}</span>
                        <SampleStatusBadge status={row.sample.status} />
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span className="text-muted-foreground">{row.progress.label}</span>
                    {row.criticalCount > 0 ? (
                      <div className="mt-0.5">
                        <CriticalBadge label={`${row.criticalCount} critical`} />
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <LabStatusBadge status={row.status} />
                    {row.priority !== "ROUTINE" ? (
                      <p className="text-destructive mt-0.5 text-[10px] font-medium">
                        {row.priority}
                      </p>
                    ) : null}
                  </td>
                  <td className="text-muted-foreground px-3 py-2 text-right text-[10px]">
                    {formatRelative(row.orderedAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="text-muted-foreground text-[11px]">
        {worklist.rows.length} of {worklist.total} order{worklist.total === 1 ? "" : "s"} shown.
        Results become visible on the patient chart only after verification.
      </p>
    </div>
  )
}

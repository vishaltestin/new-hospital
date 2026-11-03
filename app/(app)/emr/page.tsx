import type { Metadata } from "next"
import Link from "next/link"
import { Activity, FileText, Stethoscope, Timer } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { requirePermission } from "@/lib/rbac/guard"
import { listEncounters } from "@/lib/queries/emr"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Clinical records" }
export const dynamic = "force-dynamic"

const TYPES = {
  OPD: "OPD",
  IPD: "Inpatient",
  EMERGENCY: "Emergency",
  TELE: "Teleconsult",
} as const

export default async function ClinicalRecordsPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string; q?: string }>
}) {
  const context = await requirePermission("emr:read", { nextPath: "/emr" })
  const raw = await searchParams

  const scope =
    raw.scope === "today" || raw.scope === "all" ? raw.scope : "open"
  const q = typeof raw.q === "string" ? raw.q : undefined

  const { rows, total } = await listEncounters(context, { scope, q })
  const openCount = rows.filter((row) => row.status === "IN_PROGRESS").length
  const todayCount = rows.filter(
    (row) =>
      new Date(row.startedAt).toDateString() === new Date().toDateString()
  ).length
  const pendingOrders = rows.reduce((sum, row) => sum + row._count.orders, 0)

  return (
    <div className="space-y-4">
      <PageHeader
        title="Clinical records"
        description="Every encounter — OPD, inpatient and emergency — with its notes, orders and observations."
        icon={FileText}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Clinical records" },
        ]}
        actions={
          <div className="flex gap-1.5">
            {(["open", "today", "all"] as const).map((option) => {
              const params = new URLSearchParams()
              if (option !== "open") params.set("scope", option)
              if (q) params.set("q", q)
              return (
                <Button
                  key={option}
                  asChild
                  size="sm"
                  variant={scope === option ? "default" : "outline"}
                >
                  <Link href={`/emr${params.toString() ? `?${params}` : ""}`}>
                    {option === "open"
                      ? "Open"
                      : option === "today"
                        ? "Today"
                        : "All"}
                  </Link>
                </Button>
              )
            })}
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Encounters"
          value={total}
          icon={FileText}
          hint={`${openCount} in progress`}
        />
        <StatCard label="Started today" value={todayCount} icon={Timer} />
        <StatCard
          label="Inpatient charts"
          value={rows.filter((row) => row.type === "IPD").length}
          icon={Stethoscope}
        />
        <StatCard
          label="Orders on these charts"
          value={pendingOrders}
          icon={Activity}
        />
      </div>

      <Card>
        <CardContent className="p-0">
          {rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No encounters in this view. Start a consultation from the OPD
              queue and the chart appears here automatically.
            </p>
          ) : (
            <ul className="divide-y">
              {rows.map((row) => (
                <li key={row.id}>
                  <Link
                    href={`/encounters/${row.id}`}
                    className="flex flex-wrap items-center gap-2 px-3 py-2.5 hover:bg-muted/40"
                  >
                    <span className="font-mono text-[11px]">
                      {row.encounterNo}
                    </span>
                    <Badge
                      variant="outline"
                      className="text-[10px] font-normal"
                    >
                      {TYPES[row.type]}
                    </Badge>
                    <span className="text-sm font-medium">
                      {row.patient.firstName} {row.patient.lastName}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {row.patient.mrn}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {row.doctorProfile?.user.name ?? "Unassigned"}
                      {row.department ? ` · ${row.department.name}` : ""}
                    </span>
                    <span
                      className={cn(
                        "ml-auto text-[11px] tabular-nums",
                        row.status === "IN_PROGRESS"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-muted-foreground"
                      )}
                    >
                      {row.status.replace(/_/g, " ").toLowerCase()} ·{" "}
                      {formatDateTime(row.startedAt)}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {row._count.notes} notes · {row._count.orders} orders
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

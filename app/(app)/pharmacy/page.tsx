import type { Metadata } from "next"
import Link from "next/link"
import {
  AlertTriangle,
  Boxes,
  PackageCheck,
  Pill,
  ShieldAlert,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import {
  ControlledBadge,
  PrescriptionStatusBadge,
} from "@/components/pharmacy/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getPharmacyStats,
  listPrescriptions,
  type PharmacyScope,
} from "@/lib/queries/pharmacy"
import { formatCurrency, formatRelative } from "@/lib/format"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Pharmacy" }
export const dynamic = "force-dynamic"

const SCOPES: { key: PharmacyScope; label: string }[] = [
  { key: "pending", label: "To dispense" },
  { key: "dispensed", label: "Dispensed" },
  { key: "today", label: "Prescribed today" },
  { key: "all", label: "All" },
]

export default async function PharmacyPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string; q?: string }>
}) {
  const context = await requirePermission("pharmacy:read", {
    nextPath: "/pharmacy",
  })
  const params = await searchParams
  const scope = (SCOPES.find((item) => item.key === params.scope)?.key ??
    "pending") as PharmacyScope

  const [rows, stats] = await Promise.all([
    listPrescriptions(context, { scope, q: params.q }),
    getPharmacyStats(context),
  ])

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pharmacy"
        description="Prescriptions to dispense, batch stock and expiry, and the controlled-drug register."
        icon={Pill}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Pharmacy" },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/pharmacy/stock">
                <Boxes /> Stock
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/pharmacy/drugs">
                <Pill /> Formulary
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="To dispense"
          value={stats.pending}
          hint={`${stats.controlledPending} with controlled drugs`}
          icon={PackageCheck}
          className={
            stats.controlledPending > 0 ? "border-destructive/40" : undefined
          }
        />
        <StatCard
          label="Dispensed today"
          value={stats.dispensedToday}
          icon={PackageCheck}
        />
        <StatCard
          label="Low stock batches"
          value={stats.lowStock}
          hint={`${stats.expiringSoon} batches expiring in 90 days`}
          icon={AlertTriangle}
        />
        <StatCard
          label="Stock on hand"
          value={formatCurrency(stats.stockValue, { currency, locale })}
          hint={`${stats.skus} batches live · ${stats.expired} expired`}
          icon={Boxes}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {SCOPES.map((item) => (
          <Button
            key={item.key}
            asChild
            size="xs"
            variant={item.key === scope ? "default" : "outline"}
          >
            <Link href={`/pharmacy?scope=${item.key}`}>{item.label}</Link>
          </Button>
        ))}
        <form className="ml-auto" action="/pharmacy">
          <input type="hidden" name="scope" value={scope} />
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Rx no, UHID or name…"
            className="h-7 w-56 rounded-md border border-input bg-background px-2 text-xs"
          />
        </form>
      </div>

      <DataGrid
        searchable={false}
        columns={[
          { id: "prescription", header: "Prescription" },
          { id: "patient", header: "Patient" },
          { id: "drugs", header: "Drugs", wrap: true },
          { id: "context", header: "Context", wrap: true },
          { id: "progress", header: "Progress" },
          { id: "status", header: "Status" },
          { id: "written", header: "Written", align: "right" },
        ]}
        rows={rows.map((row) => ({
          id: String(row.id),
          className: "hover:bg-muted/40",
          cells: {
            prescription: (
              <>
                <Link
                  href={`/pharmacy/${row.id}`}
                  className="font-mono text-[11px] hover:underline"
                >
                  {row.prescriptionNo}
                </Link>
                {row.hasControlled ? (
                  <div className="mt-0.5">
                    <ControlledBadge />
                  </div>
                ) : null}
              </>
            ),
            patient: (
              <>
                <Link
                  href={`/patients/${row.patient.id}`}
                  className="hover:underline"
                >
                  {row.patient.firstName} {row.patient.lastName}
                </Link>
                <p className="font-mono text-[10px] text-muted-foreground">
                  {row.patient.mrn}
                </p>
              </>
            ),
            drugs: (
              <>
                <div className="space-y-0.5">
                  {row.items.slice(0, 3).map((item) => (
                    <p key={item.id}>
                      {item.drugName} {item.strength}
                      <span className="text-muted-foreground">
                        {" "}
                        · {item.dose} · {item.frequency}
                      </span>
                    </p>
                  ))}
                  {row.items.length > 3 ? (
                    <p className="text-muted-foreground">
                      +{row.items.length - 3} more
                    </p>
                  ) : null}
                </div>
              </>
            ),
            context: (
              <>
                {row.admission ? (
                  <Link
                    href={`/ipd/${row.admission.id}`}
                    className="hover:underline"
                  >
                    {row.admission.admissionNo}
                    <span className="block text-[10px] text-muted-foreground">
                      {row.admission.ward?.name ?? "IPD"}
                    </span>
                  </Link>
                ) : row.encounter ? (
                  <Link
                    href={`/encounters/${row.encounter.id}`}
                    className="hover:underline"
                  >
                    {row.encounter.encounterNo}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">OPD</span>
                )}
              </>
            ),
            progress: (
              <>
                <span className="text-muted-foreground">
                  {row.progress.label}
                </span>
                <p className="text-[10px] text-muted-foreground">
                  {row.progress.dispensedUnits}/{row.progress.totalUnits} units
                </p>
              </>
            ),
            status: (
              <>
                <PrescriptionStatusBadge status={row.status} />
              </>
            ),
            written: (
              <>
                {formatRelative(row.prescribedAt)}
                <span className="block">{row.prescribedBy?.name ?? "—"}</span>
              </>
            ),
          },
        }))}
        emptyState="Nothing waiting in this bucket."
      />

      <p className="text-[11px] text-muted-foreground">
        {rows.length} prescription{rows.length === 1 ? "" : "s"} · dispensed
        amounts are parked for billing and carry the GST rate of each drug.{" "}
        {stats.controlledPending > 0 ? (
          <span className="flex items-center gap-1 text-destructive">
            <ShieldAlert className="size-3" /> {stats.controlledPending}{" "}
            prescription(s) include a controlled substance.
          </span>
        ) : null}
      </p>
    </div>
  )
}

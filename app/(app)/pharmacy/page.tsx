import type { Metadata } from "next"
import Link from "next/link"
import { AlertTriangle, Boxes, PackageCheck, Pill, ShieldAlert } from "lucide-react"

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
  const context = await requirePermission("pharmacy:read", { nextPath: "/pharmacy" })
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
          className={stats.controlledPending > 0 ? "border-destructive/40" : undefined}
        />
        <StatCard label="Dispensed today" value={stats.dispensedToday} icon={PackageCheck} />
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
            className="border-input bg-background h-7 w-56 rounded-md border px-2 text-xs"
          />
        </form>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Prescription</th>
              <th className="px-3 py-2 text-left font-medium">Patient</th>
              <th className="px-3 py-2 text-left font-medium">Drugs</th>
              <th className="px-3 py-2 text-left font-medium">Context</th>
              <th className="px-3 py-2 text-left font-medium">Progress</th>
              <th className="px-3 py-2 text-left font-medium">Status</th>
              <th className="px-3 py-2 text-right font-medium">Written</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-muted-foreground px-3 py-10 text-center">
                  Nothing waiting in this bucket.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="hover:bg-muted/40">
                  <td className="px-3 py-2">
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
                  </td>
                  <td className="px-3 py-2">
                    <Link href={`/patients/${row.patient.id}`} className="hover:underline">
                      {row.patient.firstName} {row.patient.lastName}
                    </Link>
                    <p className="text-muted-foreground font-mono text-[10px]">
                      {row.patient.mrn}
                    </p>
                  </td>
                  <td className="px-3 py-2">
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
                        <p className="text-muted-foreground">+{row.items.length - 3} more</p>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    {row.admission ? (
                      <Link href={`/ipd/${row.admission.id}`} className="hover:underline">
                        {row.admission.admissionNo}
                        <span className="text-muted-foreground block text-[10px]">
                          {row.admission.ward?.name ?? "IPD"}
                        </span>
                      </Link>
                    ) : row.encounter ? (
                      <Link href={`/encounters/${row.encounter.id}`} className="hover:underline">
                        {row.encounter.encounterNo}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">OPD</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span className="text-muted-foreground">{row.progress.label}</span>
                    <p className="text-muted-foreground text-[10px]">
                      {row.progress.dispensedUnits}/{row.progress.totalUnits} units
                    </p>
                  </td>
                  <td className="px-3 py-2">
                    <PrescriptionStatusBadge status={row.status} />
                  </td>
                  <td className="text-muted-foreground px-3 py-2 text-right text-[10px]">
                    {formatRelative(row.prescribedAt)}
                    <span className="block">{row.prescribedBy?.name ?? "—"}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="text-muted-foreground text-[11px]">
        {rows.length} prescription{rows.length === 1 ? "" : "s"} · dispensed amounts are parked for
        billing and carry the GST rate of each drug.{" "}
        {stats.controlledPending > 0 ? (
          <span className="text-destructive flex items-center gap-1">
            <ShieldAlert className="size-3" /> {stats.controlledPending} prescription(s) include a
            controlled substance.
          </span>
        ) : null}
      </p>
    </div>
  )
}

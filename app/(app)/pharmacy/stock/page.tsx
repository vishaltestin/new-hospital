import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Boxes } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { AdjustStockButton } from "@/components/pharmacy/stock-forms"
import { ExpiryBadge } from "@/components/pharmacy/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { getPharmacyStats, listBatches } from "@/lib/queries/pharmacy"
import { formatCurrency } from "@/lib/format"
import { DRUG_FORM_LABELS } from "@/lib/validation/pharmacy"

export const metadata: Metadata = { title: "Pharmacy stock" }
export const dynamic = "force-dynamic"

const FILTERS = [
  { key: "all", label: "All batches" },
  { key: "expiring", label: "Expiring ≤ 90 days" },
  { key: "expired", label: "Expired" },
  { key: "low", label: "Low stock" },
] as const

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>
}) {
  const context = await requirePermission("pharmacy:read", { nextPath: "/pharmacy/stock" })
  const params = await searchParams
  const filter = (FILTERS.find((item) => item.key === params.filter)?.key ?? "all") as
    | "all"
    | "expiring"
    | "expired"
    | "low"

  const [batches, stats] = await Promise.all([
    listBatches(context, { filter }),
    getPharmacyStats(context),
  ])

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const canManage = context.can("pharmacy:stock")

  return (
    <div className="space-y-4">
      <PageHeader
        title="Batch stock"
        description="Every batch on the shelf with its expiry, so nothing dies on it."
        icon={Boxes}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Pharmacy", href: "/pharmacy" },
          { label: "Stock" },
        ]}
        actions={
          <Button asChild size="sm" variant="ghost">
            <Link href="/pharmacy/drugs">
              <ArrowLeft /> Formulary
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Live batches" value={stats.skus} icon={Boxes} />
        <StatCard label="Expiring ≤ 90 days" value={stats.expiringSoon} hint="dispense these first" />
        <StatCard label="Expired batches" value={stats.expired} hint="write off and dispose" />
        <StatCard
          label="Value at cost"
          value={formatCurrency(stats.stockValue, { currency, locale })}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map((item) => (
          <Button
            key={item.key}
            asChild
            size="xs"
            variant={item.key === filter ? "default" : "outline"}
          >
            <Link href={`/pharmacy/stock?filter=${item.key}`}>{item.label}</Link>
          </Button>
        ))}
      </div>

      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Drug</th>
              <th className="px-3 py-2 text-left font-medium">Batch</th>
              <th className="px-3 py-2 text-left font-medium">Expiry</th>
              <th className="px-3 py-2 text-right font-medium">On hand</th>
              <th className="px-3 py-2 text-right font-medium">MRP</th>
              <th className="px-3 py-2 text-right font-medium">Cost</th>
              <th className="px-3 py-2 text-left font-medium">Location</th>
              <th className="px-3 py-2 text-right font-medium">Issued</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {batches.length === 0 ? (
              <tr>
                <td colSpan={9} className="text-muted-foreground px-3 py-10 text-center">
                  No batches in this view.
                </td>
              </tr>
            ) : (
              batches.map((batch) => (
                <tr key={batch.id} className="hover:bg-muted/40">
                  <td className="px-3 py-2">
                    <p className="font-medium">{batch.drug.name}</p>
                    <p className="text-muted-foreground text-[10px]">
                      {DRUG_FORM_LABELS[batch.drug.form as keyof typeof DRUG_FORM_LABELS] ??
                        batch.drug.form}{" "}
                      {batch.drug.strength} · <span className="font-mono">{batch.drug.code}</span>
                    </p>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px]">{batch.batchNo}</td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-1.5">
                      {batch.expiryDate.toISOString().slice(0, 10)}
                      <ExpiryBadge bucket={batch.bucket} days={batch.daysToExpiry} />
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <span
                      className={
                        batch.quantity === 0
                          ? "text-muted-foreground"
                          : batch.quantity <= 20
                            ? "font-medium text-amber-700 dark:text-amber-400"
                            : ""
                      }
                    >
                      {batch.quantity}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatCurrency(batch.mrp, { currency, locale })}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatCurrency(batch.purchaseRate, { currency, locale })}
                  </td>
                  <td className="text-muted-foreground px-3 py-2">{batch.location ?? "—"}</td>
                  <td className="text-muted-foreground px-3 py-2 text-right">
                    {batch._count.dispenseItems}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {canManage ? (
                      <AdjustStockButton
                        batchId={batch.id}
                        label={`${batch.drug.name} · ${batch.batchNo}`}
                        quantity={batch.quantity}
                      />
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="text-muted-foreground text-[11px]">
        Batching is first-expiry-first-out: the worklist always offers the batch closest to expiry.
        Every movement above is mirrored in the stock ledger with the user who made it.
      </p>
    </div>
  )
}

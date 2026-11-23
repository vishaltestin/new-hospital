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
import { DataGrid } from "@/components/data-grid"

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
  const context = await requirePermission("pharmacy:read", {
    nextPath: "/pharmacy/stock",
  })
  const params = await searchParams
  const filter = (FILTERS.find((item) => item.key === params.filter)?.key ??
    "all") as "all" | "expiring" | "expired" | "low"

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
        <StatCard
          label="Expiring ≤ 90 days"
          value={stats.expiringSoon}
          hint="dispense these first"
        />
        <StatCard
          label="Expired batches"
          value={stats.expired}
          hint="write off and dispose"
        />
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
            <Link href={`/pharmacy/stock?filter=${item.key}`}>
              {item.label}
            </Link>
          </Button>
        ))}
      </div>

      <DataGrid
        columns={[
          { id: "drug", header: "Drug" },
          { id: "batch", header: "Batch" },
          { id: "expiry", header: "Expiry" },
          { id: "on_hand", header: "On hand", align: "right" },
          { id: "mrp", header: "MRP", align: "right" },
          { id: "cost", header: "Cost", align: "right" },
          { id: "location", header: "Location", wrap: true },
          { id: "issued", header: "Issued", align: "right" },
          { id: "actions", header: "", align: "right", sortable: false },
        ]}
        rows={batches.map((batch) => ({
          id: String(batch.id),
          className: "hover:bg-muted/40",
          cells: {
            drug: (
              <>
                <p className="font-medium">{batch.drug.name}</p>
                <p className="text-[10px] text-muted-foreground">
                  {DRUG_FORM_LABELS[
                    batch.drug.form as keyof typeof DRUG_FORM_LABELS
                  ] ?? batch.drug.form}{" "}
                  {batch.drug.strength} ·{" "}
                  <span className="font-mono">{batch.drug.code}</span>
                </p>
              </>
            ),
            batch: <>{batch.batchNo}</>,
            expiry: (
              <>
                <span className="flex items-center gap-1.5">
                  {batch.expiryDate.toISOString().slice(0, 10)}
                  <ExpiryBadge
                    bucket={batch.bucket}
                    days={batch.daysToExpiry}
                  />
                </span>
              </>
            ),
            on_hand: (
              <>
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
              </>
            ),
            mrp: <>{formatCurrency(batch.mrp, { currency, locale })}</>,
            cost: (
              <>{formatCurrency(batch.purchaseRate, { currency, locale })}</>
            ),
            location: <>{batch.location ?? "—"}</>,
            issued: <>{batch._count.dispenseItems}</>,
            actions: (
              <>
                {canManage ? (
                  <AdjustStockButton
                    batchId={batch.id}
                    label={`${batch.drug.name} · ${batch.batchNo}`}
                    quantity={batch.quantity}
                  />
                ) : null}
              </>
            ),
          },
        }))}
        emptyState="No batches in this view."
      />

      <p className="text-[11px] text-muted-foreground">
        Batching is first-expiry-first-out: the worklist always offers the batch
        closest to expiry. Every movement above is mirrored in the stock ledger
        with the user who made it.
      </p>
    </div>
  )
}

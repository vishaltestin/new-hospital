import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Boxes, Pill } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import {
  DrugDialog,
  ReceiveBatchButton,
} from "@/components/pharmacy/stock-forms"
import {
  ControlledBadge,
  ExpiryBadge,
} from "@/components/pharmacy/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { listDrugs } from "@/lib/queries/pharmacy"
import { formatCurrency } from "@/lib/format"
import {
  DRUG_FORM_LABELS,
  DRUG_SCHEDULE_LABELS,
} from "@/lib/validation/pharmacy"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Formulary" }
export const dynamic = "force-dynamic"

export default async function FormularyPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; low?: string }>
}) {
  const context = await requirePermission("pharmacy:read", {
    nextPath: "/pharmacy/drugs",
  })
  const params = await searchParams

  const drugs = await listDrugs(context, {
    q: params.q,
    lowStockOnly: params.low === "1",
  })

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const canManage = context.can("pharmacy:stock")

  return (
    <div className="space-y-4">
      <PageHeader
        title="Formulary & stock in"
        description="Every drug the pharmacy stocks, with its batches, prices and reorder level."
        icon={Pill}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Pharmacy", href: "/pharmacy" },
          { label: "Formulary" },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/pharmacy">
                <ArrowLeft /> Worklist
              </Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href="/pharmacy/stock">
                <Boxes /> Batch stock
              </Link>
            </Button>
            {canManage ? <DrugDialog /> : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          asChild
          size="xs"
          variant={params.low === "1" ? "default" : "outline"}
        >
          <Link href="/pharmacy/drugs">All drugs</Link>
        </Button>
        <Button
          asChild
          size="xs"
          variant={params.low === "1" ? "outline" : "default"}
        >
          <Link href="/pharmacy/drugs?low=1">Reorder level</Link>
        </Button>
        <form className="ml-auto" action="/pharmacy/drugs">
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Name, generic or code…"
            className="h-7 w-56 rounded-md border border-input bg-background px-2 text-xs"
          />
        </form>
      </div>

      <DataGrid
        searchable={false}
        columns={[
          { id: "drug", header: "Drug" },
          { id: "form", header: "Form" },
          { id: "schedule", header: "Schedule", hideBelow: "2xl" },
          { id: "stock", header: "Stock", align: "right" },
          { id: "nearest_expiry", header: "Nearest expiry" },
          { id: "value", header: "Value", align: "right" },
          { id: "rx", header: "Rx", align: "right", hideBelow: "2xl" },
          { id: "actions", header: "", align: "right", sortable: false },
        ]}
        rows={drugs.map((drug) => ({
          id: String(drug.id),
          className: "hover:bg-muted/40",
          cells: {
            drug: (
              <>
                <p className="font-medium">{drug.name}</p>
                <p className="text-[10px] text-muted-foreground">
                  {drug.genericName ?? "—"} ·{" "}
                  <span className="font-mono">{drug.code}</span>
                </p>
              </>
            ),
            form: (
              <>
                {DRUG_FORM_LABELS[drug.form as keyof typeof DRUG_FORM_LABELS] ??
                  drug.form}
                <span className="text-muted-foreground"> {drug.strength}</span>
              </>
            ),
            schedule: (
              <>
                <div className="flex items-center gap-1">
                  <Badge variant="outline" className="text-[10px]">
                    {DRUG_SCHEDULE_LABELS[
                      drug.schedule as keyof typeof DRUG_SCHEDULE_LABELS
                    ] ?? drug.schedule}
                  </Badge>
                  {drug.isControlled ? <ControlledBadge /> : null}
                </div>
              </>
            ),
            stock: (
              <>
                <span
                  className={
                    drug.stock === 0 ? "font-medium text-destructive" : ""
                  }
                >
                  {drug.stock}
                </span>
                <span className="text-muted-foreground"> {drug.unit}</span>
              </>
            ),
            nearest_expiry: (
              <>
                {drug.nextExpiry ? (
                  <span className="flex items-center gap-1.5">
                    {drug.nextExpiry.toISOString().slice(0, 10)}
                    <ExpiryBadge
                      bucket={
                        (drug.daysToExpiry ?? 0) <= 7
                          ? "critical"
                          : (drug.daysToExpiry ?? 0) <= 90
                            ? "warning"
                            : "ok"
                      }
                      days={drug.daysToExpiry ?? 0}
                    />
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </>
            ),
            value: <>{formatCurrency(drug.value, { currency, locale })}</>,
            rx: <>{drug._count.prescriptionItems}</>,
            actions: (
              <>
                {canManage ? (
                  <div className="flex justify-end gap-1">
                    <ReceiveBatchButton
                      drug={{ id: drug.id, name: drug.name }}
                    />
                    <DrugDialog
                      drug={{
                        id: drug.id,
                        code: drug.code,
                        name: drug.name,
                        genericName: drug.genericName,
                        form: drug.form,
                        strength: drug.strength,
                        unit: drug.unit,
                        schedule: drug.schedule,
                        isControlled: drug.isControlled,
                        gstRate: drug.gstRate.toString(),
                        hsnCode: drug.hsnCode,
                        storage: drug.storage,
                        isActive: drug.isActive,
                      }}
                    />
                  </div>
                ) : null}
              </>
            ),
          },
        }))}
        emptyState="No drugs match. Add one to the formulary."
      />

      <p className="text-[11px] text-muted-foreground">
        Stock counts exclude expired batches. Reorder level is 20 units — the
        button above filters to drugs at or below it.
      </p>
    </div>
  )
}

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
import { ControlledBadge, ExpiryBadge } from "@/components/pharmacy/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { listDrugs } from "@/lib/queries/pharmacy"
import { formatCurrency } from "@/lib/format"
import { DRUG_FORM_LABELS, DRUG_SCHEDULE_LABELS } from "@/lib/validation/pharmacy"

export const metadata: Metadata = { title: "Formulary" }
export const dynamic = "force-dynamic"

export default async function FormularyPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; low?: string }>
}) {
  const context = await requirePermission("pharmacy:read", { nextPath: "/pharmacy/drugs" })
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
        <Button asChild size="xs" variant={params.low === "1" ? "default" : "outline"}>
          <Link href="/pharmacy/drugs">All drugs</Link>
        </Button>
        <Button asChild size="xs" variant={params.low === "1" ? "outline" : "default"}>
          <Link href="/pharmacy/drugs?low=1">Reorder level</Link>
        </Button>
        <form className="ml-auto" action="/pharmacy/drugs">
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Name, generic or code…"
            className="border-input bg-background h-7 w-56 rounded-md border px-2 text-xs"
          />
        </form>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Drug</th>
              <th className="px-3 py-2 text-left font-medium">Form</th>
              <th className="px-3 py-2 text-left font-medium">Schedule</th>
              <th className="px-3 py-2 text-right font-medium">Stock</th>
              <th className="px-3 py-2 text-left font-medium">Nearest expiry</th>
              <th className="px-3 py-2 text-right font-medium">Value</th>
              <th className="px-3 py-2 text-right font-medium">Rx</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {drugs.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-muted-foreground px-3 py-10 text-center">
                  No drugs match. Add one to the formulary.
                </td>
              </tr>
            ) : (
              drugs.map((drug) => (
                <tr key={drug.id} className="hover:bg-muted/40">
                  <td className="px-3 py-2">
                    <p className="font-medium">{drug.name}</p>
                    <p className="text-muted-foreground text-[10px]">
                      {drug.genericName ?? "—"} · <span className="font-mono">{drug.code}</span>
                    </p>
                  </td>
                  <td className="px-3 py-2">
                    {DRUG_FORM_LABELS[drug.form as keyof typeof DRUG_FORM_LABELS] ?? drug.form}
                    <span className="text-muted-foreground"> {drug.strength}</span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <Badge variant="outline" className="text-[10px]">
                        {DRUG_SCHEDULE_LABELS[drug.schedule as keyof typeof DRUG_SCHEDULE_LABELS] ??
                          drug.schedule}
                      </Badge>
                      {drug.isControlled ? <ControlledBadge /> : null}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <span className={drug.stock === 0 ? "text-destructive font-medium" : ""}>
                      {drug.stock}
                    </span>
                    <span className="text-muted-foreground"> {drug.unit}</span>
                  </td>
                  <td className="px-3 py-2">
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
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatCurrency(drug.value, { currency, locale })}
                  </td>
                  <td className="text-muted-foreground px-3 py-2 text-right">
                    {drug._count.prescriptionItems}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {canManage ? (
                      <div className="flex justify-end gap-1">
                        <ReceiveBatchButton drug={{ id: drug.id, name: drug.name }} />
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
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="text-muted-foreground text-[11px]">
        Stock counts exclude expired batches. Reorder level is 20 units — the button above filters to
        drugs at or below it.
      </p>
    </div>
  )
}

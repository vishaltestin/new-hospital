import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, FlaskConical } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { LabTestDialog } from "@/components/diagnostics/catalog-dialogs"
import { requirePermission } from "@/lib/rbac/guard"
import { getLabCatalogue } from "@/lib/queries/diagnostics"
import { formatCurrency } from "@/lib/format"
import { LAB_CATEGORY_LABELS, SPECIMEN_LABELS } from "@/lib/validation/diagnostics"

export const metadata: Metadata = { title: "Test catalogue" }
export const dynamic = "force-dynamic"

export default async function LabCatalogPage() {
  const context = await requirePermission("lab:read", { nextPath: "/lab/catalog" })
  const tests = await getLabCatalogue(context)
  const canManage = context.can("lab:verify")

  const grouped = new Map<string, typeof tests>()
  for (const test of tests) {
    const list = grouped.get(test.category) ?? []
    list.push(test)
    grouped.set(test.category, list)
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Laboratory catalogue"
        description="Tests, reference ranges, critical limits and prices. Ranges are snapshotted onto every order, so edits only affect future work."
        icon={FlaskConical}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Laboratory", href: "/lab" },
          { label: "Catalogue" },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/lab">
                <ArrowLeft /> Worklist
              </Link>
            </Button>
            {canManage ? <LabTestDialog /> : null}
          </>
        }
      />

      <div className="space-y-5">
        {[...grouped.entries()].map(([category, list]) => (
          <section key={category}>
            <h2 className="mb-1.5 text-sm font-medium">
              {LAB_CATEGORY_LABELS[category as keyof typeof LAB_CATEGORY_LABELS] ?? category}
              <span className="text-muted-foreground ml-1.5 text-xs font-normal">
                {list.length} test{list.length === 1 ? "" : "s"}
              </span>
            </h2>
            <div className="overflow-hidden rounded-lg border">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Test</th>
                    <th className="px-3 py-2 text-left font-medium">Specimen</th>
                    <th className="px-3 py-2 text-left font-medium">Reference</th>
                    <th className="px-3 py-2 text-left font-medium">Critical</th>
                    <th className="px-3 py-2 text-right font-medium">Price</th>
                    <th className="px-3 py-2 text-right font-medium">TAT</th>
                    <th className="px-3 py-2 text-right font-medium">Orders</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {list.map((test) => (
                    <tr key={test.id} className="hover:bg-muted/40">
                      <td className="px-3 py-2">
                        <p className="font-medium">{test.name}</p>
                        <p className="text-muted-foreground font-mono text-[10px]">{test.code}</p>
                      </td>
                      <td className="px-3 py-2">
                        {SPECIMEN_LABELS[test.specimen as keyof typeof SPECIMEN_LABELS] ??
                          test.specimen}
                      </td>
                      <td className="text-muted-foreground px-3 py-2 tabular-nums">
                        {test.resultKind === "TEXT"
                          ? (test.refText ?? "—")
                          : test.refLow != null && test.refHigh != null
                            ? `${test.refLow} – ${test.refHigh} ${test.unit ?? ""}`
                            : test.refLow != null
                              ? `≥ ${test.refLow}`
                              : test.refHigh != null
                                ? `≤ ${test.refHigh}`
                                : "—"}
                      </td>
                      <td className="text-muted-foreground px-3 py-2 tabular-nums">
                        {test.criticalLow != null || test.criticalHigh != null ? (
                          <Badge variant="outline" className="text-[10px]">
                            {test.criticalLow != null && test.criticalHigh != null
                              ? `${test.criticalLow} / ${test.criticalHigh}`
                              : test.criticalLow != null
                                ? `≤ ${test.criticalLow}`
                                : `≥ ${test.criticalHigh}`}
                          </Badge>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatCurrency(test.price, {
                          currency: context.organization?.currency ?? "INR",
                          locale: context.organization?.locale ?? "en-IN",
                        })}
                      </td>
                      <td className="text-muted-foreground px-3 py-2 text-right">
                        {test.tatHours}h
                      </td>
                      <td className="text-muted-foreground px-3 py-2 text-right">
                        {test._count.items}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {canManage ? (
                          <LabTestDialog
                            test={{
                              code: test.code,
                              name: test.name,
                              category: test.category,
                              specimen: test.specimen,
                              resultKind: test.resultKind,
                              unit: test.unit,
                              refLow: test.refLow?.toString() ?? null,
                              refHigh: test.refHigh?.toString() ?? null,
                              refText: test.refText,
                              criticalLow: test.criticalLow?.toString() ?? null,
                              criticalHigh: test.criticalHigh?.toString() ?? null,
                              price: test.price.toString(),
                              tatHours: test.tatHours,
                              isActive: test.isActive,
                            }}
                          />
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

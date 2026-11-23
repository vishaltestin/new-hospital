import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, FileText } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { TariffDialog } from "@/components/billing/price-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { listTariffs } from "@/lib/queries/billing"
import { formatCurrency } from "@/lib/format"
import { toNumber } from "@/lib/billing/money"
import {
  CHARGE_SOURCE_LABELS,
  CHARGE_SOURCE_TYPES,
} from "@/lib/validation/billing"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Tariffs" }
export const dynamic = "force-dynamic"

export default async function TariffsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string }>
}) {
  const context = await requirePermission("billing:read", {
    nextPath: "/billing/tariffs",
  })
  const params = await searchParams
  const tariffs = await listTariffs(context, {
    q: params.q,
    category: params.category,
  })

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number) => formatCurrency(value, { currency, locale })
  const canManage = context.can("package:manage")

  const byCategory = new Map<string, typeof tariffs>()
  for (const tariff of tariffs) {
    const bucket = byCategory.get(tariff.category) ?? []
    bucket.push(tariff)
    byCategory.set(tariff.category, bucket)
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tariff master"
        description="The price list behind every charge. Beds, lab tests and drugs carry their own price; everything else is priced here."
        icon={FileText}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Billing", href: "/billing" },
          { label: "Tariffs" },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="ghost">
              <Link href="/billing">
                <ArrowLeft /> Invoices
              </Link>
            </Button>
            {canManage ? (
              <TariffDialog currency={currency} locale={locale} />
            ) : null}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          asChild
          size="xs"
          variant={params.category ? "outline" : "default"}
        >
          <Link href="/billing/tariffs">All</Link>
        </Button>
        {CHARGE_SOURCE_TYPES.map((value) => (
          <Button
            key={value}
            asChild
            size="xs"
            variant={params.category === value ? "default" : "outline"}
          >
            <Link href={`/billing/tariffs?category=${value}`}>
              {CHARGE_SOURCE_LABELS[value]}
            </Link>
          </Button>
        ))}
        <form className="ml-auto" action="/billing/tariffs">
          {params.category ? (
            <input type="hidden" name="category" value={params.category} />
          ) : null}
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Code or name…"
            className="h-7 w-48 rounded-md border border-input bg-background px-2 text-xs"
          />
        </form>
      </div>

      {byCategory.size === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-xs text-muted-foreground">
            No tariffs in this category yet.
          </CardContent>
        </Card>
      ) : (
        Array.from(byCategory.entries()).map(([category, rows]) => (
          <Card key={category}>
            <CardContent className="space-y-2 py-3">
              <p className="text-[11px] font-medium text-muted-foreground">
                {CHARGE_SOURCE_LABELS[
                  category as keyof typeof CHARGE_SOURCE_LABELS
                ] ?? category}{" "}
                · {rows.length}
              </p>
              <DataGrid
                searchable={false}
                columns={[
                  { id: "code", header: "Code" },
                  { id: "name", header: "Name" },
                  { id: "department", header: "Department" },
                  { id: "price", header: "Price", align: "right" },
                  { id: "gst", header: "GST", align: "right" },
                  { id: "status", header: "Status" },
                  {
                    id: "actions",
                    header: "",
                    align: "right",
                    sortable: false,
                  },
                ]}
                rows={rows.map((tariff) => ({
                  id: String(tariff.id),
                  cells: {
                    code: <>{tariff.code}</>,
                    name: (
                      <>
                        {tariff.name}
                        {tariff.notes ? (
                          <span className="block text-[10px] text-muted-foreground">
                            {tariff.notes}
                          </span>
                        ) : null}
                      </>
                    ),
                    department: <>{tariff.department?.name ?? "—"}</>,
                    price: <>{money(toNumber(tariff.price))}</>,
                    gst: <>{toNumber(tariff.gstRate)}%</>,
                    status: (
                      <>
                        <Badge
                          variant={tariff.isActive ? "secondary" : "outline"}
                          className="text-[10px]"
                        >
                          {tariff.isActive ? "active" : "retired"}
                        </Badge>
                      </>
                    ),
                    actions: (
                      <>
                        {canManage ? (
                          <TariffDialog
                            currency={currency}
                            locale={locale}
                            tariff={{
                              id: tariff.id,
                              code: tariff.code,
                              name: tariff.name,
                              category: tariff.category,
                              price: toNumber(tariff.price),
                              gstRate: toNumber(tariff.gstRate),
                              isActive: tariff.isActive,
                            }}
                            trigger={
                              <Button size="xs" variant="ghost">
                                Edit
                              </Button>
                            }
                          />
                        ) : null}
                      </>
                    ),
                  },
                }))}
              />
            </CardContent>
          </Card>
        ))
      )}
    </div>
  )
}

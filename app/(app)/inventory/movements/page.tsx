import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ArrowRightLeft, Search } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { requirePermission } from "@/lib/rbac/guard"
import {
  listIssues,
  listMovements,
  listStoreLocations,
} from "@/lib/queries/inventory"
import { formatCurrency, formatDateTime, titleCase } from "@/lib/format"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Stock ledger" }
export const dynamic = "force-dynamic"

const INCOMING = new Set(["RECEIPT", "RETURN"])

export default async function StockLedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ locationId?: string; type?: string; q?: string }>
}) {
  const context = await requirePermission("inventory:read", {
    nextPath: "/inventory/movements",
  })
  const params = await searchParams

  const [locations, movements, issues] = await Promise.all([
    listStoreLocations(context),
    listMovements(context, {
      locationId: params.locationId,
      type: params.type,
    }),
    listIssues(context, { locationId: params.locationId }),
  ])

  const filtered = params.q
    ? movements.filter(
        (movement) =>
          movement.item.name.toLowerCase().includes(params.q!.toLowerCase()) ||
          movement.item.code.toLowerCase().includes(params.q!.toLowerCase())
      )
    : movements

  const received = filtered
    .filter((movement) => INCOMING.has(movement.type))
    .reduce((sum, movement) => sum + movement.quantity, 0)
  const issued = filtered
    .filter((movement) => movement.type === "ISSUE")
    .reduce((sum, movement) => sum + movement.quantity, 0)

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stock ledger"
        description="Every movement carries the balance it left behind, so the shelf can always be explained."
        icon={ArrowRightLeft}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Inventory", href: "/inventory" },
          { label: "Ledger" },
        ]}
        actions={
          <Button asChild size="sm" variant="ghost">
            <Link href="/inventory">
              <ArrowLeft /> Back to stores
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Movements shown"
          value={filtered.length}
          icon={ArrowRightLeft}
        />
        <StatCard
          label="Units received"
          value={received}
          hint="receipts and returns"
        />
        <StatCard
          label="Units issued"
          value={issued}
          hint={`${issues.length} issue notes`}
        />
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm">Movements</CardTitle>
          <form
            className="flex items-center gap-2"
            action="/inventory/movements"
          >
            <select
              name="locationId"
              defaultValue={params.locationId ?? ""}
              className="h-7 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">All stores</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
            <select
              name="type"
              defaultValue={params.type ?? ""}
              className="h-7 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">All types</option>
              {["RECEIPT", "ISSUE", "RETURN", "ADJUSTMENT", "WASTAGE"].map(
                (type) => (
                  <option key={type} value={type}>
                    {titleCase(type)}
                  </option>
                )
              )}
            </select>
            <Input
              name="q"
              defaultValue={params.q ?? ""}
              placeholder="Item"
              className="h-7 w-32 text-xs"
            />
            <Button type="submit" size="xs" variant="outline">
              <Search /> Filter
            </Button>
          </form>
        </CardHeader>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              No movements match this filter.
            </p>
          ) : (
            <DataGrid
              bare
              searchable={false}
              columns={[
                { id: "when", header: "When" },
                { id: "item", header: "Item", wrap: true },
                { id: "store", header: "Store" },
                { id: "type", header: "Type" },
                { id: "quantity", header: "Quantity", align: "right" },
                { id: "balance", header: "Balance", align: "right" },
                { id: "reference", header: "Reference", wrap: true },
                { id: "by", header: "By" },
              ]}
              rows={filtered.map((movement) => ({
                id: String(movement.id),
                cells: {
                  when: <>{formatDateTime(movement.createdAt)}</>,
                  item: (
                    <>
                      <p className="text-sm">{movement.item.name}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {movement.item.code}
                      </p>
                    </>
                  ),
                  store: <>{movement.location.name}</>,
                  type: <>{titleCase(movement.type)}</>,
                  quantity: (
                    <>
                      {movement.type === "ADJUSTMENT"
                        ? movement.quantity
                        : `${INCOMING.has(movement.type) ? "+" : "−"}${movement.quantity}`}
                    </>
                  ),
                  balance: <>{movement.balanceAfter}</>,
                  reference: (
                    <>
                      {movement.referenceType ?? "—"}
                      {movement.notes ? ` · ${movement.notes}` : ""}
                    </>
                  ),
                  by: <>{movement.performedBy?.name ?? "system"}</>,
                },
              }))}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Issue notes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {issues.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No stock has been issued yet.
            </p>
          ) : (
            issues.slice(0, 10).map((issue) => {
              const value = issue.lines.reduce(
                (sum, line) => sum + Number(line.item.unitCost) * line.quantity,
                0
              )
              return (
                <div key={issue.id} className="rounded-md border p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-mono text-xs">{issue.issueNo}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {issue.ward ? issue.ward.name : "Central store"} ·{" "}
                        {formatDateTime(issue.createdAt)}
                      </p>
                    </div>
                    <span className="text-xs tabular-nums">
                      {formatCurrency(value)}
                    </span>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-[11px]">
                    {issue.lines.map((line, index) => (
                      <li key={index} className="flex justify-between">
                        <span>
                          {line.item.name} × {line.quantity} {line.item.unit}
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          {formatCurrency(
                            Number(line.item.unitCost) * line.quantity
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })
          )}
        </CardContent>
      </Card>
    </div>
  )
}

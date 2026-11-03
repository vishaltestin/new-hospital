import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRightLeft, ClipboardList, Package, Search, ShoppingCart, Wallet } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { BelowReorderPill } from "@/components/operations/status-badges"
import { IssueStockDialog, StockMovementDialog, StoreItemDialog } from "@/components/operations/inventory-forms"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getInventorySummary,
  getReorderQueue,
  getStockBoard,
  listFacilityDepartments,
  listIssues,
  listStoreItems,
  listWardOptions,
} from "@/lib/queries/inventory"
import { formatCurrency, formatDateTime, titleCase } from "@/lib/format"

export const metadata: Metadata = { title: "Stores & inventory" }
export const dynamic = "force-dynamic"

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ locationId?: string; q?: string }>
}) {
  const context = await requirePermission("inventory:read", { nextPath: "/inventory" })
  const params = await searchParams

  const [board, summary, reorder, issues, items, wards, departments] = await Promise.all([
    getStockBoard(context, { locationId: params.locationId, q: params.q }),
    getInventorySummary(context),
    getReorderQueue(context),
    listIssues(context),
    listStoreItems(context),
    listWardOptions(context),
    listFacilityDepartments(context),
  ])

  const canManage = context.can("inventory:manage")
  const canIssue = context.can("inventory:issue")

  const storeOptions = board.locations.map((location) => ({
    id: location.id,
    label: `${location.name} (${location.code})`,
  }))
  const itemOptions = items.map((item) => ({
    id: item.id,
    label: `${item.name} (${item.code})`,
    unit: item.unit,
    unitCost: Number(item.unitCost),
    gstRate: Number(item.gstRate),
  }))

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stores & inventory"
        description="Stock on the shelf, what has left it, and what has to be bought before the ward asks."
        icon={Package}
        breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Inventory" }]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/inventory/movements">
                <ArrowRightLeft /> Ledger
              </Link>
            </Button>
            {canManage ? (
              <StockMovementDialog
                locations={storeOptions}
                items={board.rows.map((row) => ({
                  id: row.itemId,
                  label: `${row.name} (${row.code})`,
                  unit: row.unit,
                  unitCost: row.unitCost,
                  gstRate: 0,
                }))}
                defaultLocationId={board.locationId ?? undefined}
              />
            ) : null}
            {canManage ? <StoreItemDialog /> : null}
            {canIssue ? (
              <IssueStockDialog
                locations={storeOptions}
                items={itemOptions}
                wards={wards.map((ward) => ({ id: ward.id, label: ward.name }))}
                departments={departments.map((department) => ({
                  id: department.id,
                  label: department.name,
                }))}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active items"
          value={summary.items}
          icon={Package}
          hint={`${board.total} on this store's shelves`}
        />
        <StatCard
          label="Stock value"
          value={formatCurrency(summary.value)}
          icon={Wallet}
          hint="at last agreed cost"
        />
        <StatCard
          label="At reorder level"
          value={summary.belowReorder}
          icon={ClipboardList}
          hint={reorder.length > 0 ? `${reorder.length} to replenish` : "nothing to buy"}
        />
        <StatCard
          label="Issues raised"
          value={summary.issues}
          icon={ArrowRightLeft}
          hint="all time, from every store"
        />
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm">Shelf stock</CardTitle>
          <form className="flex items-center gap-2" action="/inventory">
            <select
              name="locationId"
              defaultValue={board.locationId ?? ""}
              className="border-input bg-background h-7 rounded-md border px-2 text-xs"
            >
              {board.locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
            <Input
              name="q"
              defaultValue={params.q ?? ""}
              placeholder="Search item"
              className="h-7 w-40 text-xs"
            />
            <Button type="submit" size="xs" variant="outline">
              <Search /> Filter
            </Button>
          </form>
        </CardHeader>
        <CardContent className="p-0">
          {board.rows.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">
              Nothing is stocked at this store yet. A goods receipt is what puts stock on the shelf.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">On hand</TableHead>
                  <TableHead className="text-right">Reorder at</TableHead>
                  <TableHead className="text-right">Unit cost</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {board.rows.map((row) => (
                  <TableRow key={row.itemId}>
                    <TableCell>
                      <p className="text-sm font-medium">{row.name}</p>
                      <p className="text-muted-foreground font-mono text-[11px]">{row.code}</p>
                    </TableCell>
                    <TableCell className="text-xs">{titleCase(row.category)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.quantity} <span className="text-muted-foreground text-[11px]">{row.unit}</span>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-right tabular-nums">
                      {row.reorderLevel}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(row.unitCost)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(row.value)}
                    </TableCell>
                    <TableCell className="text-right">
                      <BelowReorderPill below={row.belowReorder} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm">Replenishment queue</CardTitle>
            <span className="text-muted-foreground text-[11px]">to twice the reorder level</span>
          </CardHeader>
          <CardContent className="p-0">
            {reorder.length === 0 ? (
              <p className="text-muted-foreground p-6 text-center text-sm">
                Every item is above its reorder level.
              </p>
            ) : (
              <div className="divide-y">
                {reorder.slice(0, 10).map((row) => (
                  <div key={row.itemId} className="flex items-center justify-between px-4 py-2">
                    <div>
                      <p className="text-sm">{row.name}</p>
                      <p className="text-muted-foreground text-[11px]">
                        {row.onHand} in stock · level {row.reorderLevel} · order {row.suggestedQty}{" "}
                        {row.unit}
                      </p>
                    </div>
                    <span className="text-xs tabular-nums">
                      {formatCurrency(row.estimatedCost)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm">Recent issues</CardTitle>
            <Button asChild size="xs" variant="ghost">
              <Link href="/procurement">
                <ShoppingCart /> Procurement
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {issues.length === 0 ? (
              <p className="text-muted-foreground p-6 text-center text-sm">
                Nothing has been issued from the store yet.
              </p>
            ) : (
              <div className="divide-y">
                {issues.slice(0, 8).map((issue) => (
                  <div key={issue.id} className="px-4 py-2">
                    <div className="flex items-center justify-between">
                      <p className="font-mono text-xs">{issue.issueNo}</p>
                      <span className="text-muted-foreground text-[11px]">
                        {formatDateTime(issue.createdAt)}
                      </span>
                    </div>
                    <p className="text-muted-foreground text-[11px]">
                      {issue.ward?.name ?? issue.location.name} ·{" "}
                      {issue.lines.length} item{issue.lines.length === 1 ? "" : "s"}
                      {issue.issuedBy ? ` · ${issue.issuedBy.name}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

import type { Metadata } from "next"
import Link from "next/link"
import {
  ClipboardList,
  FileText,
  PackageCheck,
  ShoppingCart,
  Truck,
  Wallet,
} from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  OrderActions,
  PurchaseOrderDialog,
  ReceiveDialog,
  RequisitionDecision,
  RequisitionDialog,
  ReverseReceiptButton,
  VendorDialog,
} from "@/components/operations/procurement-forms"
import {
  PurchaseOrderStatusBadge,
  ReceiptStatusBadge,
  RequisitionStatusBadge,
} from "@/components/operations/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getProcurementSummary,
  listGoodsReceipts,
  listPurchaseOrders,
  listRequisitions,
  listVendorOptions,
  listVendors,
} from "@/lib/queries/procurement"
import {
  getReorderQueue,
  listFacilityDepartments,
  listItemOptions,
  listStoreLocations,
} from "@/lib/queries/inventory"
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format"

export const metadata: Metadata = { title: "Procurement" }
export const dynamic = "force-dynamic"

export default async function ProcurementPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const context = await requirePermission("procurement:read", { nextPath: "/procurement" })
  const params = await searchParams

  const [summary, requisitions, orders, receipts, vendors, vendorOptions, items, locations, reorder, departments] =
    await Promise.all([
      getProcurementSummary(context),
      listRequisitions(context, { status: params.status === "all" ? undefined : undefined }),
      listPurchaseOrders(context),
      listGoodsReceipts(context),
      listVendors(context),
      listVendorOptions(context),
      listItemOptions(context),
      listStoreLocations(context),
      getReorderQueue(context),
      listFacilityDepartments(context),
    ])

  const canRequest = context.can("procurement:request")
  const canApprove = context.can("procurement:approve")
  const canReceive = context.can("procurement:receive")

  const pendingRequisitions = requisitions.filter(
    (requisition) => requisition.status === "SUBMITTED" || requisition.status === "DRAFT"
  )
  const approvedRequisitions = requisitions.filter(
    (requisition) => requisition.status === "APPROVED" && !requisition.order
  )
  const openOrders = orders.filter(
    (order) => order.status === "APPROVED" || order.status === "PARTIALLY_RECEIVED"
  )

  const storeOptions = locations.map((location) => ({
    id: location.id,
    label: `${location.name} (${location.code})`,
  }))

  return (
    <div className="space-y-4">
      <PageHeader
        title="Procurement"
        description="Requisitions go up for approval, become a priced order, and only become stock when the goods are accepted."
        icon={ShoppingCart}
        breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Procurement" }]}
        actions={
          <>
            {canRequest ? <VendorDialog /> : null}
            {canRequest ? (
              <RequisitionDialog
                items={items}
                departments={departments.map((department) => ({
                  id: department.id,
                  label: department.name,
                }))}
                suggestions={reorder.slice(0, 10).map((row) => ({
                  itemId: row.itemId,
                  name: row.name,
                  suggestedQty: row.suggestedQty,
                  unitCost: row.unitCost,
                }))}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Awaiting approval"
          value={summary.pendingRequisitions}
          icon={ClipboardList}
          hint={`${summary.pendingOrders} order(s) also pending`}
        />
        <StatCard
          label="Open orders"
          value={summary.openOrders}
          icon={ShoppingCart}
          hint={`${formatCurrency(summary.openValue)} not yet received`}
        />
        <StatCard
          label="Receipts posted"
          value={summary.receipts}
          icon={PackageCheck}
          hint="goods accepted into stock"
        />
        <StatCard
          label="Invoiced"
          value={formatCurrency(summary.spend)}
          icon={Wallet}
          hint="against posted receipts"
        />
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm">Requisitions</CardTitle>
          <span className="text-muted-foreground text-[11px]">
            {pendingRequisitions.length} pending · {approvedRequisitions.length} ready to order
          </span>
        </CardHeader>
        <CardContent className="p-0">
          {requisitions.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">
              No requisitions yet. Raise one from the reorder queue.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Requisition</TableHead>
                  <TableHead>Raised by</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Lines</TableHead>
                  <TableHead className="text-right">Estimate</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requisitions.slice(0, 12).map((requisition) => {
                  const estimate = requisition.lines.reduce(
                    (sum, line) => sum + line.quantity * Number(line.estimatedCost),
                    0
                  )
                  return (
                    <TableRow key={requisition.id}>
                      <TableCell>
                        <p className="font-mono text-xs">{requisition.requisitionNo}</p>
                        <p className="text-muted-foreground text-[11px]">
                          {requisition.department?.name ?? "Central"} ·{" "}
                          {formatDate(requisition.createdAt)}
                          {requisition.neededBy ? ` · needed by ${formatDate(requisition.neededBy)}` : ""}
                        </p>
                        {requisition.rejectionNote ? (
                          <p className="text-destructive text-[11px]">
                            {requisition.rejectionNote}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs">
                        {requisition.requestedBy?.name ?? "—"}
                      </TableCell>
                      <TableCell>
                        <RequisitionStatusBadge value={requisition.status} />
                      </TableCell>
                      <TableCell className="max-w-64 text-[11px]">
                        {requisition.lines
                          .slice(0, 3)
                          .map((line) => `${line.item.name} ×${line.quantity}`)
                          .join(", ")}
                        {requisition.lines.length > 3
                          ? ` +${requisition.lines.length - 3} more`
                          : ""}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(estimate)}
                      </TableCell>
                      <TableCell className="text-right">
                        {canApprove &&
                        (requisition.status === "SUBMITTED" || requisition.status === "DRAFT") ? (
                          <RequisitionDecision
                            requisitionId={requisition.id}
                            requisitionNo={requisition.requisitionNo}
                          />
                        ) : null}
                        {canRequest && requisition.status === "APPROVED" && !requisition.order ? (
                          <PurchaseOrderDialog
                            items={items}
                            vendors={vendorOptions}
                            requisition={{
                              id: requisition.id,
                              requisitionNo: requisition.requisitionNo,
                              lines: requisition.lines.map((line) => ({
                                itemId: line.item.id,
                                quantity: line.quantity,
                                estimatedCost: Number(line.estimatedCost),
                              })),
                            }}
                            trigger={
                              <Button size="xs" variant="outline">
                                <FileText /> Order
                              </Button>
                            }
                          />
                        ) : null}
                        {requisition.order ? (
                          <span className="text-muted-foreground font-mono text-[11px]">
                            {requisition.order.orderNo}
                          </span>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm">Purchase orders</CardTitle>
          {canRequest ? (
            <PurchaseOrderDialog
              items={items}
              vendors={vendorOptions}
              trigger={
                <Button size="xs" variant="outline">
                  <ShoppingCart /> New order
                </Button>
              }
            />
          ) : null}
        </CardHeader>
        <CardContent className="p-0">
          {orders.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">No orders raised yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Received</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.slice(0, 15).map((order) => (
                  <TableRow key={order.id}>
                    <TableCell>
                      <p className="font-mono text-xs">{order.orderNo}</p>
                      <p className="text-muted-foreground text-[11px]">
                        {formatDate(order.createdAt)}
                        {order.expectedAt ? ` · due ${formatDate(order.expectedAt)}` : ""}
                        {order.requisition ? ` · ${order.requisition.requisitionNo}` : ""}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs">{order.vendor.name}</TableCell>
                    <TableCell>
                      <PurchaseOrderStatusBadge value={order.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(order.totals.total)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(order.receivedValue)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        {canApprove && order.status !== "RECEIVED" ? (
                          <OrderActions orderId={order.id} status={order.status} />
                        ) : null}
                        {canReceive &&
                        order.status !== "RECEIVED" &&
                        order.status !== "CANCELLED" &&
                        order.status !== "PENDING_APPROVAL" &&
                        !order.fullyReceived ? (
                          <ReceiveDialog
                            order={{
                              id: order.id,
                              orderNo: order.orderNo,
                              vendorId: order.vendor.id,
                              vendorName: order.vendor.name,
                              freight: order.totals.freight,
                              lines: order.lines.map((line) => ({
                                itemId: line.item.id,
                                name: line.item.name,
                                outstanding: Math.max(0, line.quantity - line.receivedQty),
                                unitPrice: Number(line.unitPrice),
                                taxRate: Number(line.taxRate),
                              })),
                            }}
                            locations={storeOptions}
                          />
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm">Goods receipts</CardTitle>
            <span className="text-muted-foreground text-[11px]">
              {openOrders.length} order(s) still open
            </span>
          </CardHeader>
          <CardContent className="p-0">
            {receipts.length === 0 ? (
              <p className="text-muted-foreground p-6 text-center text-sm">
                No deliveries have been accepted yet.
              </p>
            ) : (
              <div className="divide-y">
                {receipts.slice(0, 10).map((receipt) => (
                  <div key={receipt.id} className="px-4 py-2">
                    <div className="flex items-center justify-between">
                      <p className="font-mono text-xs">{receipt.grnNo}</p>
                      <div className="flex items-center gap-2">
                        <ReceiptStatusBadge value={receipt.status} />
                        {canReceive ? (
                          <ReverseReceiptButton
                            receiptId={receipt.id}
                            grnNo={receipt.grnNo}
                            disabled={receipt.status !== "POSTED"}
                          />
                        ) : null}
                      </div>
                    </div>
                    <p className="text-muted-foreground text-[11px]">
                      {receipt.vendor.name}
                      {receipt.order ? ` · ${receipt.order.orderNo}` : " · direct"}
                      {receipt.invoiceNo ? ` · bill ${receipt.invoiceNo}` : ""} ·{" "}
                      {formatCurrency(Number(receipt.invoiceAmount))} ·{" "}
                      {formatDateTime(receipt.receivedAt)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Vendors</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {vendors.slice(0, 8).map((vendor) => (
                <div key={vendor.id} className="flex items-center justify-between px-4 py-2">
                  <div>
                    <p className="text-sm">{vendor.name}</p>
                    <p className="text-muted-foreground text-[11px]">
                      {vendor.code} · {vendor.paymentTermDays} days credit ·{" "}
                      {vendor._count.purchaseOrders} order(s)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px]">{vendor.isActive ? "" : "inactive"}</span>
                    {canRequest ? (
                      <VendorDialog
                        vendor={{
                          id: vendor.id,
                          code: vendor.code,
                          name: vendor.name,
                          category: vendor.category as string,
                          contactName: vendor.contactName,
                          phone: vendor.phone,
                          email: vendor.email,
                          gstin: vendor.gstin,
                          paymentTermDays: vendor.paymentTermDays,
                          rating: vendor.rating,
                        }}
                        trigger={
                          <Button size="xs" variant="ghost">
                            <Truck /> Edit
                          </Button>
                        }
                      />
                    ) : null}
                  </div>
                </div>
              ))}
              {vendors.length === 0 ? (
                <p className="text-muted-foreground p-6 text-center text-sm">
                  No vendors on file. Add one before raising an order.
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>

      {reorder.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Reorder queue</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">
              {reorder.length} item(s) at or below their reorder level:
            </span>
            {reorder.slice(0, 10).map((row) => (
              <span key={row.itemId} className="rounded border px-2 py-0.5">
                {row.name} · {row.suggestedQty} {row.unit}
              </span>
            ))}
            <Button asChild size="xs" variant="ghost">
              <Link href="/inventory">Stores</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}

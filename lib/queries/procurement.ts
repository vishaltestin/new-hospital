import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import {
  num,
  orderLineTotals,
  purchaseOrderTotals,
  threeWayMatch,
} from "@/lib/operations/rules"

function orgScope(context: SessionContext) {
  return { organizationId: context.organizationId ?? "" }
}

export async function listVendors(context: SessionContext, filter: { q?: string } = {}) {
  return prisma.vendor.findMany({
    where: {
      ...orgScope(context),
      ...(filter.q
        ? { OR: [{ code: { contains: filter.q } }, { name: { contains: filter.q } }] }
        : {}),
    },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    take: 200,
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      contactName: true,
      phone: true,
      email: true,
      gstin: true,
      paymentTermDays: true,
      rating: true,
      isActive: true,
      _count: { select: { purchaseOrders: true } },
    },
  })
}

export async function listVendorOptions(context: SessionContext) {
  const vendors = await prisma.vendor.findMany({
    where: { ...orgScope(context), isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, code: true, name: true, paymentTermDays: true },
  })
  return vendors.map((vendor) => ({
    ...vendor,
    label: `${vendor.name} (${vendor.code})`,
  }))
}

export async function listRequisitions(
  context: SessionContext,
  filter: { status?: string } = {}
) {
  return prisma.purchaseRequisition.findMany({
    where: {
      ...orgScope(context),
      ...(filter.status ? { status: filter.status as never } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 80,
    select: {
      id: true,
      requisitionNo: true,
      status: true,
      neededBy: true,
      justification: true,
      rejectionNote: true,
      approvedAt: true,
      createdAt: true,
      department: { select: { name: true } },
      requestedBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      order: { select: { id: true, orderNo: true, status: true } },
      lines: {
        select: {
          quantity: true,
          estimatedCost: true,
          item: { select: { id: true, code: true, name: true, unit: true } },
        },
      },
    },
  })
}

export async function listPurchaseOrders(
  context: SessionContext,
  filter: { status?: string; vendorId?: string } = {}
) {
  const orders = await prisma.purchaseOrder.findMany({
    where: {
      ...orgScope(context),
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(filter.vendorId ? { vendorId: filter.vendorId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 80,
    select: {
      id: true,
      orderNo: true,
      status: true,
      orderedAt: true,
      expectedAt: true,
      freightAmount: true,
      notes: true,
      createdAt: true,
      vendor: { select: { id: true, code: true, name: true } },
      requisition: { select: { id: true, requisitionNo: true } },
      createdBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      lines: {
        select: {
          id: true,
          quantity: true,
          receivedQty: true,
          unitPrice: true,
          taxRate: true,
          item: { select: { id: true, code: true, name: true, unit: true } },
        },
      },
      receipts: {
        where: { status: "POSTED" },
        select: { id: true, grnNo: true, receivedAt: true, invoiceAmount: true },
      },
    },
  })

  return orders.map((order) => {
    const totals = purchaseOrderTotals(
      order.lines.map((line) => ({
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        taxRate: line.taxRate,
      })),
      order.freightAmount
    )
    const receivedValue = order.lines.reduce(
      (sum, line) => sum + line.receivedQty * num(line.unitPrice),
      0
    )
    return {
      ...order,
      totals,
      receivedValue: Math.round(receivedValue * 100) / 100,
      outstanding: order.lines.reduce(
        (sum, line) => sum + Math.max(0, line.quantity - line.receivedQty),
        0
      ),
      fullyReceived: order.lines.every((line) => line.receivedQty >= line.quantity),
    }
  })
}

export async function getPurchaseOrder(context: SessionContext, orderId: string) {
  const order = await prisma.purchaseOrder.findFirst({
    where: { id: orderId, ...orgScope(context) },
    select: {
      id: true,
      orderNo: true,
      status: true,
      notes: true,
      freightAmount: true,
      orderedAt: true,
      expectedAt: true,
      createdAt: true,
      vendor: {
        select: {
          id: true,
          code: true,
          name: true,
          contactName: true,
          phone: true,
          paymentTermDays: true,
        },
      },
      requisition: { select: { id: true, requisitionNo: true } },
      lines: {
        select: {
          id: true,
          quantity: true,
          receivedQty: true,
          unitPrice: true,
          taxRate: true,
          item: { select: { id: true, code: true, name: true, unit: true } },
        },
      },
      receipts: {
        orderBy: { receivedAt: "desc" },
        select: {
          id: true,
          grnNo: true,
          status: true,
          invoiceNo: true,
          invoiceAmount: true,
          receivedAt: true,
          receivedBy: { select: { name: true } },
          lines: {
            select: {
              quantity: true,
              rejectedQty: true,
              unitPrice: true,
              item: { select: { code: true, name: true } },
            },
          },
        },
      },
    },
  })

  if (!order) return null

  const totals = purchaseOrderTotals(
    order.lines.map((line) => ({
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      taxRate: line.taxRate,
    })),
    order.freightAmount
  )

  return { ...order, totals }
}

export async function listGoodsReceipts(
  context: SessionContext,
  filter: { vendorId?: string } = {}
) {
  return prisma.goodsReceipt.findMany({
    where: {
      ...orgScope(context),
      ...(filter.vendorId ? { vendorId: filter.vendorId } : {}),
    },
    orderBy: { receivedAt: "desc" },
    take: 80,
    select: {
      id: true,
      grnNo: true,
      status: true,
      invoiceNo: true,
      invoiceAmount: true,
      taxAmount: true,
      receivedAt: true,
      vendor: { select: { id: true, name: true } },
      order: { select: { id: true, orderNo: true } },
      receivedBy: { select: { name: true } },
      lines: {
        select: {
          quantity: true,
          rejectedQty: true,
          unitPrice: true,
          item: { select: { code: true, name: true } },
        },
      },
    },
  })
}

/** The three-way match for one receipt, as the stores desk sees it. */
export async function getReceiptMatch(context: SessionContext, receiptId: string) {
  const receipt = await prisma.goodsReceipt.findFirst({
    where: { id: receiptId, ...orgScope(context) },
    select: {
      id: true,
      grnNo: true,
      invoiceAmount: true,
      receivedAt: true,
      order: {
        select: {
          orderNo: true,
          freightAmount: true,
          lines: { select: { itemId: true, quantity: true, unitPrice: true, taxRate: true } },
        },
      },
      lines: { select: { itemId: true, quantity: true, unitPrice: true, taxRate: true } },
    },
  })
  if (!receipt) return null

  const match = threeWayMatch({
    ordered: receipt.order?.lines.map((line) => ({
      itemId: line.itemId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      taxRate: line.taxRate,
    })) ?? [],
    received: receipt.lines.map((line) => ({
      itemId: line.itemId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      taxRate: line.taxRate,
    })),
    invoiceAmount: receipt.invoiceAmount,
    freight: receipt.order ? num(receipt.order.freightAmount) : 0,
  })

  const taxAmount = receipt.lines.reduce(
    (sum, line) => sum + orderLineTotals(line).taxAmount,
    0
  )

  return { receipt, match, taxAmount }
}

export async function getProcurementSummary(context: SessionContext) {
  const [pendingRequisitions, pendingOrders, openOrders, receipts, spend] = await Promise.all([
    prisma.purchaseRequisition.count({
      where: { ...orgScope(context), status: "SUBMITTED" },
    }),
    prisma.purchaseOrder.count({
      where: { ...orgScope(context), status: "PENDING_APPROVAL" },
    }),
    prisma.purchaseOrder.findMany({
      where: { ...orgScope(context), status: { in: ["APPROVED", "PARTIALLY_RECEIVED"] } },
      select: {
        lines: { select: { quantity: true, receivedQty: true, unitPrice: true, taxRate: true } },
        freightAmount: true,
      },
    }),
    prisma.goodsReceipt.count({ where: { ...orgScope(context), status: "POSTED" } }),
    prisma.goodsReceipt.aggregate({
      where: { ...orgScope(context), status: "POSTED" },
      _sum: { invoiceAmount: true },
    }),
  ])

  const openValue = openOrders.reduce((sum, order) => {
    const outstanding = order.lines.map((line) => ({
      quantity: Math.max(0, line.quantity - line.receivedQty),
      unitPrice: line.unitPrice,
      taxRate: line.taxRate,
    }))
    return sum + purchaseOrderTotals(outstanding, order.freightAmount).total
  }, 0)

  return {
    pendingRequisitions,
    pendingOrders,
    openOrders: openOrders.length,
    openValue: Math.round(openValue * 100) / 100,
    receipts,
    spend: num(spend._sum.invoiceAmount),
  }
}

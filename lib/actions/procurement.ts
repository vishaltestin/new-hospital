"use server"

/**
 * Procurement actions — vendor master, purchase requisitions, purchase orders
 * and goods receipts.
 *
 * The rules that matter:
 *
 *   • A requisition is raised by the department and approved by someone with
 *     `procurement:approve`; the person who raised it is told why a rejection
 *     happened, and an approved requisition becomes exactly one order.
 *   • An order is priced from its lines, never from a total typed in: the
 *     action recomputes `subtotal`, tax and freight with `purchaseOrderTotals`.
 *   • Stock moves on the GRN, not on the order. Posting a receipt writes one
 *     `StoreMovement` per accepted line inside the same transaction that marks
 *     the order received; a rejected quantity is recorded but never stocked.
 *   • A receipt cannot exceed what is still outstanding on the line, and a
 *     vendor bill that disagrees with the goods accepted is flagged rather than
 *     silently posted.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma, type Tx } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import {
  balanceAfter,
  orderLineTotals,
  purchaseOrderTotals,
  threeWayMatch,
} from "@/lib/operations/rules"
import {
  goodsReceiptSchema,
  purchaseOrderActionSchema,
  purchaseOrderSchema,
  receiptIdSchema,
  requisitionDecisionSchema,
  requisitionSchema,
  vendorSchema,
} from "@/lib/validation/operations"

function revalidateProcurement(extra: string[] = []) {
  revalidatePath("/procurement")
  revalidatePath("/procurement/orders")
  revalidatePath("/procurement/receipts")
  revalidatePath("/procurement/vendors")
  revalidatePath("/inventory")
  for (const path of extra) revalidatePath(path)
}

export const upsertVendor = protectedAction<unknown, { id: string }>(
  "procurement:request",
  async (context, input) => {
    const parsed = vendorSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId) {
      return actionError("Your account is not attached to an organisation.", { code: "FORBIDDEN" })
    }

    const clash = await prisma.vendor.findFirst({
      where: {
        organizationId: context.organizationId,
        code: data.code,
        ...(data.id ? { id: { not: data.id } } : {}),
      },
      select: { id: true },
    })
    if (clash) return actionError(`Vendor code ${data.code} is already in use.`, { code: "CONFLICT" })

    const payload = {
      organizationId: context.organizationId,
      code: data.code.toUpperCase(),
      name: data.name,
      category: data.category,
      contactName: data.contactName || null,
      phone: data.phone || null,
      email: data.email || null,
      address: data.address || null,
      gstin: data.gstin || null,
      drugLicenceNo: data.drugLicenceNo || null,
      paymentTermDays: data.paymentTermDays,
      rating: data.rating,
      isActive: data.isActive,
      notes: data.notes || null,
    }

    const vendor = data.id
      ? await prisma.vendor.update({ where: { id: data.id }, data: payload })
      : await prisma.vendor.create({ data: payload })

    revalidateProcurement()
    return actionOk({ id: vendor.id }, `${vendor.name} saved`)
  }
)

export const createRequisition = protectedAction<unknown, { id: string; requisitionNo: string }>(
  "procurement:request",
  async (context, input) => {
    const parsed = requisitionSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const items = await prisma.storeItem.findMany({
      where: { id: { in: data.lines.map((line) => line.itemId) } },
      select: { id: true, name: true },
    })
    if (items.length !== new Set(data.lines.map((line) => line.itemId)).size) {
      return actionError("One of the items no longer exists.", { code: "NOT_FOUND" })
    }

    const result = await prisma.$transaction(async (tx) => {
      const sequence = await consumeSequence(tx as unknown as Tx, "procurement.requisition")
      const requisition = await tx.purchaseRequisition.create({
        data: {
          requisitionNo: sequence.formatted,
          organizationId: context.organizationId!,
          facilityId: context.facilityId!,
          departmentId: data.departmentId || null,
          requestedById: context.userId,
          status: data.submit ? "SUBMITTED" : "DRAFT",
          neededBy: data.neededByISO ? new Date(data.neededByISO) : null,
          justification: data.justification || null,
        },
      })

      for (const line of data.lines) {
        await tx.purchaseRequisitionLine.create({
          data: {
            requisitionId: requisition.id,
            itemId: line.itemId,
            quantity: line.quantity,
            estimatedCost: line.estimatedCost,
          },
        })
      }
      return requisition
    })

    revalidateProcurement()
    return actionOk(
      { id: result.id, requisitionNo: result.requisitionNo },
      `${result.requisitionNo} ${data.submit ? "submitted for approval" : "saved as a draft"}`
    )
  }
)

export const decideRequisition = protectedAction<unknown, { id: string; status: string }>(
  "procurement:approve",
  async (context, input) => {
    const parsed = requisitionDecisionSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const requisition = await prisma.purchaseRequisition.findFirst({
      where: { id: data.requisitionId, organizationId: context.organizationId ?? "" },
      select: {
        id: true,
        requisitionNo: true,
        status: true,
        requestedById: true,
        lines: { select: { itemId: true, quantity: true } },
      },
    })
    if (!requisition) return actionError("Requisition not found.", { code: "NOT_FOUND" })
    if (requisition.status !== "SUBMITTED" && requisition.status !== "DRAFT") {
      return actionError(
        `${requisition.requisitionNo} is already ${requisition.status.toLowerCase()}.`,
        { code: "CONFLICT" }
      )
    }

    const updated = await prisma.purchaseRequisition.update({
      where: { id: requisition.id },
      data:
        data.decision === "APPROVE"
          ? {
              status: "APPROVED",
              approvedById: context.userId,
              approvedAt: new Date(),
              rejectionNote: null,
            }
          : {
              status: "REJECTED",
              approvedById: context.userId,
              approvedAt: new Date(),
              rejectionNote: data.note || "Not approved",
            },
      select: { id: true, requisitionNo: true, status: true },
    })

    revalidateProcurement()
    return actionOk(
      { id: updated.id, status: updated.status },
      `${updated.requisitionNo} ${data.decision === "APPROVE" ? "approved" : "rejected"}`
    )
  }
)

export const createPurchaseOrder = protectedAction<
  unknown,
  { id: string; orderNo: string; total: number }
>("procurement:request", async (context, input) => {
  const parsed = purchaseOrderSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data
  if (!context.organizationId || !context.facilityId) {
    return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
  }

  const vendor = await prisma.vendor.findFirst({
    where: { id: data.vendorId, organizationId: context.organizationId, isActive: true },
    select: { id: true, name: true },
  })
  if (!vendor) return actionError("Vendor not found or inactive.", { code: "NOT_FOUND" })

  if (data.requisitionId) {
    const requisition = await prisma.purchaseRequisition.findFirst({
      where: { id: data.requisitionId, organizationId: context.organizationId },
      select: { id: true, status: true, requisitionNo: true, order: { select: { id: true } } },
    })
    if (!requisition) return actionError("Requisition not found.", { code: "NOT_FOUND" })
    if (requisition.status !== "APPROVED") {
      return actionError(
        `${requisition.requisitionNo} must be approved before it can be ordered.`,
        { code: "CONFLICT" }
      )
    }
    if (requisition.order) {
      return actionError(`${requisition.requisitionNo} has already been ordered.`, {
        code: "CONFLICT",
      })
    }
  }

  const totals = purchaseOrderTotals(data.lines, data.freightAmount)

  const result = await prisma.$transaction(async (tx) => {
    const sequence = await consumeSequence(tx as unknown as Tx, "procurement.order")
    const order = await tx.purchaseOrder.create({
      data: {
        orderNo: sequence.formatted,
        organizationId: context.organizationId!,
        facilityId: context.facilityId!,
        vendorId: data.vendorId,
        requisitionId: data.requisitionId || null,
        createdById: context.userId,
        status: "PENDING_APPROVAL",
        expectedAt: data.expectedAtISO ? new Date(data.expectedAtISO) : null,
        freightAmount: data.freightAmount,
        notes: data.notes || null,
      },
    })

    const items = await tx.storeItem.findMany({
      where: { id: { in: data.lines.map((line) => line.itemId) } },
      select: { id: true, name: true },
    })

    for (const line of data.lines) {
      await tx.purchaseOrderLine.create({
        data: {
          orderId: order.id,
          itemId: line.itemId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          taxRate: line.taxRate,
          description: items.find((item) => item.id === line.itemId)?.name ?? null,
        },
      })
    }

    if (data.requisitionId) {
      await tx.purchaseRequisition.update({
        where: { id: data.requisitionId },
        data: { status: "ORDERED" },
      })
    }

    return order
  })

  revalidateProcurement()
  return actionOk(
    { id: result.id, orderNo: result.orderNo, total: totals.total },
    `${result.orderNo} raised on ${vendor.name} — ₹${totals.total.toLocaleString("en-IN")}`
  )
})

export const actOnPurchaseOrder = protectedAction<unknown, { id: string; status: string }>(
  "procurement:approve",
  async (context, input) => {
    const parsed = purchaseOrderActionSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const order = await prisma.purchaseOrder.findFirst({
      where: { id: data.orderId, organizationId: context.organizationId ?? "" },
      select: { id: true, orderNo: true, status: true },
    })
    if (!order) return actionError("Purchase order not found.", { code: "NOT_FOUND" })

    if (data.action === "APPROVE") {
      if (order.status !== "PENDING_APPROVAL" && order.status !== "DRAFT") {
        return actionError(`${order.orderNo} is not awaiting approval.`, { code: "CONFLICT" })
      }
    }
    if (data.action === "SEND") {
      if (order.status !== "APPROVED") {
        return actionError(`${order.orderNo} must be approved before it is sent.`, {
          code: "CONFLICT",
        })
      }
    }
    if (data.action === "CANCEL") {
      const received = await prisma.goodsReceipt.count({
        where: { orderId: order.id, status: "POSTED" },
      })
      if (received > 0) {
        return actionError("Goods have already been received against this order.", {
          code: "CONFLICT",
        })
      }
    }

    const status =
      data.action === "APPROVE" ? "APPROVED" : data.action === "SEND" ? "APPROVED" : "CANCELLED"

    const updated = await prisma.purchaseOrder.update({
      where: { id: order.id },
      data: {
        status: status as never,
        ...(data.action === "APPROVE"
          ? { approvedById: context.userId, approvedAt: new Date() }
          : {}),
        ...(data.action === "SEND" ? { orderedAt: new Date() } : {}),
      },
      select: { id: true, orderNo: true, status: true },
    })

    revalidateProcurement()
    return actionOk(
      { id: updated.id, status: updated.status },
      `${updated.orderNo} ${
        data.action === "APPROVE" ? "approved" : data.action === "SEND" ? "sent to the vendor" : "cancelled"
      }`
    )
  }
)

export const postGoodsReceipt = protectedAction<
  unknown,
  { id: string; grnNo: string; variance: number; withinTolerance: boolean }
>("procurement:receive", async (context, input) => {
  const parsed = goodsReceiptSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data
  if (!context.organizationId || !context.facilityId) {
    return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
  }

  const order = data.orderId
    ? await prisma.purchaseOrder.findFirst({
        where: { id: data.orderId, organizationId: context.organizationId },
        select: {
          id: true,
          orderNo: true,
          status: true,
          freightAmount: true,
          lines: {
            select: {
              itemId: true,
              quantity: true,
              unitPrice: true,
              taxRate: true,
              receivedQty: true,
            },
          },
        },
      })
    : null
  if (data.orderId && !order) return actionError("Purchase order not found.", { code: "NOT_FOUND" })
  if (order && order.status === "CANCELLED") {
    return actionError(`${order.orderNo} was cancelled.`, { code: "CONFLICT" })
  }

  const accepted = data.lines.filter((line) => line.quantity > 0)
  if (accepted.length === 0) {
    return actionError("Nothing was accepted on this delivery.", { code: "VALIDATION" })
  }

  if (order) {
    for (const line of accepted) {
      const ordered = order.lines.find((row) => row.itemId === line.itemId)
      if (!ordered) {
        return actionError("This delivery contains an item that is not on the order.", {
          code: "VALIDATION",
        })
      }
      const outstanding = ordered.quantity - ordered.receivedQty
      if (line.quantity > outstanding) {
        return actionError(
          `Only ${outstanding} unit(s) of one line are still outstanding on ${order.orderNo}.`,
          { code: "CONFLICT" }
        )
      }
    }
  }

  const match = threeWayMatch({
    ordered: order?.lines.map((line) => ({
      itemId: line.itemId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      taxRate: line.taxRate,
    })) ?? [],
    received: accepted.map((line) => ({
      itemId: line.itemId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      taxRate: line.taxRate,
    })),
    invoiceAmount: data.invoiceAmount,
    freight: order?.freightAmount ?? 0,
  })

  const result = await prisma.$transaction(async (tx) => {
    const sequence = await consumeSequence(tx as unknown as Tx, "procurement.grn")
    const receipt = await tx.goodsReceipt.create({
      data: {
        grnNo: sequence.formatted,
        organizationId: context.organizationId!,
        facilityId: context.facilityId!,
        vendorId: data.vendorId,
        orderId: data.orderId || null,
        locationId: data.locationId,
        receivedById: context.userId,
        status: "POSTED",
        invoiceNo: data.invoiceNo || null,
        invoiceDate: data.invoiceDateISO ? new Date(data.invoiceDateISO) : null,
        invoiceAmount: data.invoiceAmount,
        taxAmount: accepted.reduce(
          (sum, line) => sum + orderLineTotals(line).taxAmount,
          0
        ),
        notes: data.notes || null,
      },
    })

    for (const line of accepted) {
      await tx.goodsReceiptLine.create({
        data: {
          receiptId: receipt.id,
          itemId: line.itemId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          taxRate: line.taxRate,
          batchNo: line.batchNo || null,
          expiryDate: line.expiryISO ? new Date(line.expiryISO) : null,
          rejectedQty: line.rejectedQty,
        },
      })

      const stock = await tx.storeStock.upsert({
        where: { itemId_locationId: { itemId: line.itemId, locationId: data.locationId } },
        update: {},
        create: { itemId: line.itemId, locationId: data.locationId, quantity: 0 },
      })
      const next = balanceAfter(stock.quantity, "RECEIPT", line.quantity)
      await tx.storeStock.update({ where: { id: stock.id }, data: { quantity: next } })
      await tx.storeMovement.create({
        data: {
          facilityId: context.facilityId!,
          itemId: line.itemId,
          locationId: data.locationId,
          type: "RECEIPT",
          quantity: line.quantity,
          balanceAfter: next,
          unitCost: line.unitPrice,
          referenceType: "GRN",
          referenceId: receipt.id,
          performedById: context.userId,
        },
      })

      // The item's last agreed cost follows the delivery.
      await tx.storeItem.update({
        where: { id: line.itemId },
        data: { unitCost: line.unitPrice },
      })

      if (order) {
        const orderedLine = order.lines.find((row) => row.itemId === line.itemId)
        if (orderedLine) {
          await tx.purchaseOrderLine.updateMany({
            where: { orderId: order.id, itemId: line.itemId },
            data: { receivedQty: { increment: line.quantity } },
          })
        }
      }
    }

    if (order) {
      const lines = await tx.purchaseOrderLine.findMany({
        where: { orderId: order.id },
        select: { quantity: true, receivedQty: true },
      })
      const complete = lines.every((line) => line.receivedQty >= line.quantity)
      await tx.purchaseOrder.update({
        where: { id: order.id },
        data: { status: complete ? "RECEIVED" : "PARTIALLY_RECEIVED" },
      })
    }

    return receipt
  })

  revalidateProcurement([`/procurement/orders/${data.orderId ?? ""}`])
  const warning = match.withinTolerance
    ? ""
    : ` — bill differs from the goods by ₹${Math.abs(match.variance).toLocaleString("en-IN")}`
  return actionOk(
    {
      id: result.id,
      grnNo: result.grnNo,
      variance: match.variance,
      withinTolerance: match.withinTolerance,
    },
    `${result.grnNo} posted${warning}`
  )
})

export const reverseGoodsReceipt = protectedAction<unknown, { id: string }>(
  "procurement:receive",
  async (context, input) => {
    const parsed = receiptIdSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const receipt = await prisma.goodsReceipt.findFirst({
      where: { id: parsed.data.receiptId, organizationId: context.organizationId ?? "" },
      select: {
        id: true,
        grnNo: true,
        status: true,
        locationId: true,
        orderId: true,
        lines: { select: { itemId: true, quantity: true, unitPrice: true } },
      },
    })
    if (!receipt) return actionError("Receipt not found.", { code: "NOT_FOUND" })
    if (receipt.status !== "POSTED") {
      return actionError(`${receipt.grnNo} is not posted.`, { code: "CONFLICT" })
    }

    try {
      await prisma.$transaction(async (tx) => {
        for (const line of receipt.lines) {
          const stock = await tx.storeStock.findFirst({
            where: { itemId: line.itemId, locationId: receipt.locationId },
            select: { id: true, quantity: true },
          })
          if (!stock || stock.quantity < line.quantity) {
            throw new Error(
              "Some of this delivery has already been issued — reverse the issue first."
            )
          }
          const next = stock.quantity - line.quantity
          await tx.storeStock.update({ where: { id: stock.id }, data: { quantity: next } })
          await tx.storeMovement.create({
            data: {
              facilityId: context.facilityId!,
              itemId: line.itemId,
              locationId: receipt.locationId,
              type: "ADJUSTMENT",
              quantity: -line.quantity,
              balanceAfter: next,
              unitCost: line.unitPrice,
              referenceType: "GRN_REVERSAL",
              referenceId: receipt.id,
              performedById: context.userId,
            },
          })
          if (receipt.orderId) {
            await tx.purchaseOrderLine.updateMany({
              where: { orderId: receipt.orderId, itemId: line.itemId },
              data: { receivedQty: { decrement: line.quantity } },
            })
          }
        }

        await tx.goodsReceipt.update({
          where: { id: receipt.id },
          data: { status: "REVERSED" },
        })

        if (receipt.orderId) {
          const lines = await tx.purchaseOrderLine.findMany({
            where: { orderId: receipt.orderId },
            select: { quantity: true, receivedQty: true },
          })
          const anyReceived = lines.some((line) => line.receivedQty > 0)
          await tx.purchaseOrder.update({
            where: { id: receipt.orderId },
            data: { status: anyReceived ? "PARTIALLY_RECEIVED" : "APPROVED" },
          })
        }
      })
    } catch (error) {
      return actionError((error as Error).message, { code: "CONFLICT" })
    }

    revalidateProcurement()
    return actionOk({ id: receipt.id }, `${receipt.grnNo} reversed`)
  }
)

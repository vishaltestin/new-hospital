"use server"

/**
 * Stores and inventory actions.
 *
 * The rules that matter:
 *
 *   • Stock is a ledger. Every change writes a `StoreMovement` carrying the
 *     balance it left behind, and `StoreStock` is only ever updated through
 *     `applyMovement`, so on-hand and the ledger cannot drift apart.
 *   • An issue never goes negative: the whole issue is refused if any line is
 *     short, and the check runs inside the transaction that writes it.
 *   • An adjustment states the counted quantity rather than a delta, because a
 *     stock count is the truth and the difference is derived.
 *   • Item codes are unique per organisation, and the item master is retired,
 *     never deleted — history keeps pointing at it.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma, type Tx } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import { balanceAfter, type Money } from "@/lib/operations/rules"
import {
  issueSchema,
  stockMovementSchema,
  storeItemSchema,
  storeLocationSchema,
} from "@/lib/validation/operations"
import { withTx } from "@/lib/db/tx"

function revalidateInventory(extra: string[] = []) {
  revalidatePath("/inventory")
  revalidatePath("/inventory/movements")
  for (const path of extra) revalidatePath(path)
}

function num(value: Money | null | undefined): number {
  if (value === null || value === undefined) return 0
  return Number(value.toString())
}

export const upsertStoreItem = protectedAction<unknown, { id: string }>(
  "inventory:manage",
  async (context, input) => {
    const parsed = storeItemSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId) {
      return actionError("Your account is not attached to an organisation.", { code: "FORBIDDEN" })
    }

    const clash = await prisma.storeItem.findFirst({
      where: {
        organizationId: context.organizationId,
        code: data.code,
        ...(data.id ? { id: { not: data.id } } : {}),
      },
      select: { id: true, name: true },
    })
    if (clash) {
      return actionError(`Code ${data.code} is already used by ${clash.name}.`, {
        code: "CONFLICT",
      })
    }

    const payload = {
      organizationId: context.organizationId,
      code: data.code.toUpperCase(),
      name: data.name,
      category: data.category,
      unit: data.unit,
      packSize: data.packSize,
      reorderLevel: data.reorderLevel,
      unitCost: data.unitCost,
      gstRate: data.gstRate,
      hsnCode: data.hsnCode || null,
      isActive: data.isActive,
      notes: data.notes || null,
    }

    const item = data.id
      ? await prisma.storeItem.update({ where: { id: data.id }, data: payload })
      : await prisma.storeItem.create({ data: payload })

    revalidateInventory()
    return actionOk({ id: item.id }, data.id ? `${item.name} updated` : `${item.name} added to the store master`)
  }
)

export const upsertStoreLocation = protectedAction<unknown, { id: string }>(
  "inventory:manage",
  async (_context, input) => {
    const parsed = storeLocationSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!_context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const clash = await prisma.storeLocation.findFirst({
      where: {
        facilityId: _context.facilityId,
        code: data.code,
        ...(data.id ? { id: { not: data.id } } : {}),
      },
      select: { id: true },
    })
    if (clash) return actionError(`Store code ${data.code} already exists.`, { code: "CONFLICT" })

    const payload = {
      facilityId: _context.facilityId,
      code: data.code.toUpperCase(),
      name: data.name,
      wardId: data.wardId || null,
      isActive: data.isActive,
    }
    const store = data.id
      ? await prisma.storeLocation.update({ where: { id: data.id }, data: payload })
      : await prisma.storeLocation.create({ data: payload })

    revalidateInventory()
    return actionOk({ id: store.id }, `${store.name} saved`)
  }
)

/**
 * The single writer of `StoreStock`. Keeps the ledger row and the balance in
 * step, and refuses a movement that would take the shelf negative.
 */
async function applyMovement(
  tx: Tx,
  input: {
    facilityId: string
    itemId: string
    locationId: string
    type: string
    quantity: number
    unitCost?: number
    referenceType?: string | null
    referenceId?: string | null
    notes?: string | null
    performedById?: string | null
  }
) {
  const stock = await tx.storeStock.upsert({
    where: { itemId_locationId: { itemId: input.itemId, locationId: input.locationId } },
    update: {},
    create: { itemId: input.itemId, locationId: input.locationId, quantity: 0 },
  })

  const outgoing = ["ISSUE", "WASTAGE", "TRANSFER"].includes(input.type)
  if (outgoing && stock.quantity < input.quantity) {
    throw new Error(
      `Only ${stock.quantity} in stock at this store — cannot move ${input.quantity}.`
    )
  }

  const next = balanceAfter(stock.quantity, input.type, input.quantity)

  await tx.storeStock.update({ where: { id: stock.id }, data: { quantity: next } })
  const movement = await tx.storeMovement.create({
    data: {
      facilityId: input.facilityId,
      itemId: input.itemId,
      locationId: input.locationId,
      type: input.type as never,
      quantity: input.type === "ADJUSTMENT" ? next - stock.quantity : input.quantity,
      balanceAfter: next,
      unitCost: input.unitCost ?? 0,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      notes: input.notes ?? null,
      performedById: input.performedById ?? null,
    },
  })

  return { movement, balance: next }
}

export const recordStockMovement = protectedAction<
  unknown,
  { id: string; balanceAfter: number }
>("inventory:manage", async (context, input) => {
  const parsed = stockMovementSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data
  if (!context.facilityId) {
    return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
  }

  const item = await prisma.storeItem.findFirst({
    where: { id: data.itemId, organizationId: context.organizationId ?? "" },
    select: { id: true, name: true, unitCost: true },
  })
  if (!item) return actionError("Item not found.", { code: "NOT_FOUND" })

  try {
    const result = await withTx((tx) =>
      applyMovement(tx as unknown as Tx, {
        facilityId: context.facilityId!,
        itemId: data.itemId,
        locationId: data.locationId,
        type: data.type,
        quantity: data.quantity,
        unitCost: data.unitCost || num(item.unitCost),
        referenceType: "MANUAL",
        notes: data.notes || null,
        performedById: context.userId,
      })
    )
    revalidateInventory()
    return actionOk(
      { id: result.movement.id, balanceAfter: result.balance },
      `${data.type.toLowerCase()} of ${data.quantity} — balance ${result.balance}`
    )
  } catch (error) {
    return actionError((error as Error).message, { code: "CONFLICT" })
  }
})

export const issueFromStore = protectedAction<unknown, { id: string; issueNo: string }>(
  "inventory:issue",
  async (context, input) => {
    const parsed = issueSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const items = await prisma.storeItem.findMany({
      where: { id: { in: data.lines.map((line) => line.itemId) } },
      select: { id: true, name: true, unitCost: true },
    })
    if (items.length !== new Set(data.lines.map((line) => line.itemId)).size) {
      return actionError("One of the items no longer exists.", { code: "NOT_FOUND" })
    }

    try {
      const result = await withTx(async (tx) => {
        const sequence = await consumeSequence(tx as unknown as Tx, "store.issue")
        const issue = await tx.storeIssue.create({
          data: {
            issueNo: sequence.formatted,
            organizationId: context.organizationId!,
            facilityId: context.facilityId!,
            locationId: data.locationId,
            wardId: data.wardId || null,
            departmentId: data.departmentId || null,
            requestedById: context.userId,
            issuedById: context.userId,
            status: "ISSUED",
            notes: data.notes || null,
          },
        })

        for (const line of data.lines) {
          const item = items.find((row) => row.id === line.itemId)!
          await tx.storeIssueLine.create({
            data: {
              issueId: issue.id,
              itemId: line.itemId,
              quantity: line.quantity,
              unitCost: item.unitCost,
            },
          })
          await applyMovement(tx as unknown as Tx, {
            facilityId: context.facilityId!,
            itemId: line.itemId,
            locationId: data.locationId,
            type: "ISSUE",
            quantity: line.quantity,
            unitCost: num(item.unitCost),
            referenceType: "STORE_ISSUE",
            referenceId: issue.id,
            performedById: context.userId,
          })
        }

        return issue
      })

      revalidateInventory(["/housekeeping"])
      return actionOk({ id: result.id, issueNo: result.issueNo }, `${result.issueNo} issued`)
    } catch (error) {
      return actionError((error as Error).message, { code: "CONFLICT" })
    }
  }
)

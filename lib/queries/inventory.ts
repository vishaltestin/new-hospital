import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { num, reorderSuggestions, stockValuation } from "@/lib/operations/rules"

function orgScope(context: SessionContext) {
  return { organizationId: context.organizationId ?? "" }
}

function facilityScope(context: SessionContext) {
  return { facilityId: context.facilityId ?? "" }
}

export async function listStoreLocations(context: SessionContext) {
  return prisma.storeLocation.findMany({
    where: { ...facilityScope(context), isActive: true },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true },
  })
}

/** Every store including inactive ones — for the store management dialog. */
export async function listAllStoreLocations(context: SessionContext) {
  return prisma.storeLocation.findMany({
    where: { ...facilityScope(context) },
    orderBy: [{ isActive: "desc" }, { code: "asc" }],
    select: { id: true, code: true, name: true, wardId: true, isActive: true },
  })
}

export async function listStoreItems(
  context: SessionContext,
  filter: { q?: string; category?: string } = {}
) {
  return prisma.storeItem.findMany({
    where: {
      ...orgScope(context),
      isActive: true,
      ...(filter.category ? { category: filter.category as never } : {}),
      ...(filter.q
        ? {
            OR: [
              { code: { contains: filter.q } },
              { name: { contains: filter.q } },
            ],
          }
        : {}),
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    take: 300,
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      unit: true,
      packSize: true,
      reorderLevel: true,
      unitCost: true,
      gstRate: true,
    },
  })
}

/** Item options for pickers, priced at the last agreed cost. */
export async function listItemOptions(context: SessionContext) {
  const items = await prisma.storeItem.findMany({
    where: { ...orgScope(context), isActive: true },
    orderBy: { name: "asc" },
    take: 400,
    select: { id: true, code: true, name: true, unit: true, unitCost: true, gstRate: true },
  })
  return items.map((item) => ({
    id: item.id,
    code: item.code,
    name: item.name,
    unit: item.unit,
    unitCost: num(item.unitCost),
    gstRate: num(item.gstRate),
    label: `${item.name} (${item.code})`,
  }))
}

/**
 * Shelf-by-shelf stock for one store, with the value at last agreed cost. The
 * `belowReorder` flag is derived, so the screen and the replenishment queue
 * cannot disagree about what is short.
 */
export async function getStockBoard(
  context: SessionContext,
  filter: { locationId?: string; q?: string } = {}
) {
  const locations = await listStoreLocations(context)
  const locationId = filter.locationId ?? locations[0]?.id

  const stocks = locationId
    ? await prisma.storeStock.findMany({
        where: {
          locationId,
          item: {
            ...orgScope(context),
            isActive: true,
            ...(filter.q
              ? { OR: [{ name: { contains: filter.q } }, { code: { contains: filter.q } }] }
              : {}),
          },
        },
        orderBy: { item: { name: "asc" } },
        select: {
          quantity: true,
          item: {
            select: {
              id: true,
              code: true,
              name: true,
              category: true,
              unit: true,
              reorderLevel: true,
              unitCost: true,
            },
          },
        },
      })
    : []

  const rows = stocks.map((row) => ({
    itemId: row.item.id,
    code: row.item.code,
    name: row.item.name,
    category: row.item.category as string,
    unit: row.item.unit,
    quantity: row.quantity,
    reorderLevel: row.item.reorderLevel,
    unitCost: num(row.item.unitCost),
    value: num(row.item.unitCost) * row.quantity,
    belowReorder: row.quantity <= row.item.reorderLevel,
  }))

  return {
    locations,
    locationId: locationId ?? null,
    rows,
    total: rows.length,
    value: stockValuation(rows.map((row) => ({ quantity: row.quantity, unitCost: row.unitCost }))),
    belowReorder: rows.filter((row) => row.belowReorder).length,
  }
}

/**
 * What to buy next: every active item whose shelf total across all stores has
 * reached its reorder level, topped back up to twice the level and rounded to
 * full packs so the order can actually be picked.
 */
export async function getReorderQueue(context: SessionContext) {
  const items = await prisma.storeItem.findMany({
    where: { ...orgScope(context), isActive: true, reorderLevel: { gt: 0 } },
    orderBy: { name: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      unit: true,
      packSize: true,
      reorderLevel: true,
      unitCost: true,
      stocks: { select: { quantity: true } },
    },
  })

  const prepared = items.map((item) => ({
    id: item.id,
    itemId: item.id,
    code: item.code,
    name: item.name,
    unit: item.unit,
    packSize: item.packSize,
    reorderLevel: item.reorderLevel,
    unitCost: num(item.unitCost),
    onHand: item.stocks.reduce((sum, stock) => sum + stock.quantity, 0),
  }))

  const suggestions = reorderSuggestions(prepared)
  const byId = new Map(prepared.map((item) => [item.id, item]))

  return suggestions.map((suggestion) => {
    const item = byId.get(suggestion.itemId)
    return {
      ...suggestion,
      code: item?.code ?? "",
      name: item?.name ?? "",
      unit: item?.unit ?? "piece",
      unitCost: item?.unitCost ?? 0,
      estimatedCost: (item?.unitCost ?? 0) * suggestion.suggestedQty,
    }
  })
}

export async function getInventorySummary(context: SessionContext) {
  const [items, issues] = await Promise.all([
    prisma.storeItem.findMany({
      where: { ...orgScope(context), isActive: true },
      select: {
        id: true,
        reorderLevel: true,
        unitCost: true,
        stocks: { select: { quantity: true } },
      },
    }),
    prisma.storeIssue.count({ where: { ...orgScope(context) } }),
  ])

  let value = 0
  let belowReorder = 0
  for (const item of items) {
    const onHand = item.stocks.reduce((sum, stock) => sum + stock.quantity, 0)
    value += num(item.unitCost) * onHand
    if (item.reorderLevel > 0 && onHand <= item.reorderLevel) belowReorder += 1
  }

  return { items: items.length, value: Math.round(value * 100) / 100, issues, belowReorder }
}

export async function listMovements(
  context: SessionContext,
  filter: { itemId?: string; locationId?: string; type?: string } = {}
) {
  return prisma.storeMovement.findMany({
    where: {
      ...facilityScope(context),
      ...(filter.itemId ? { itemId: filter.itemId } : {}),
      ...(filter.locationId ? { locationId: filter.locationId } : {}),
      ...(filter.type ? { type: filter.type as never } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 150,
    select: {
      id: true,
      type: true,
      quantity: true,
      balanceAfter: true,
      unitCost: true,
      referenceType: true,
      referenceId: true,
      notes: true,
      createdAt: true,
      item: { select: { id: true, code: true, name: true, unit: true } },
      location: { select: { id: true, code: true, name: true } },
      performedBy: { select: { name: true } },
    },
  })
}

export async function listIssues(context: SessionContext, filter: { locationId?: string } = {}) {
  return prisma.storeIssue.findMany({
    where: {
      ...orgScope(context),
      ...(filter.locationId ? { locationId: filter.locationId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 60,
    select: {
      id: true,
      issueNo: true,
      status: true,
      notes: true,
      createdAt: true,
      location: { select: { name: true } },
      ward: { select: { name: true } },
      requestedBy: { select: { name: true } },
      issuedBy: { select: { name: true } },
      lines: {
        select: {
          quantity: true,
          item: { select: { code: true, name: true, unit: true, unitCost: true } },
        },
      },
    },
  })
}

/** Value of what one ward has drawn, for the consumption panel. */
export async function getWardConsumption(context: SessionContext, days = 30) {
  const since = new Date(Date.now() - days * 86_400_000)
  const issues = await prisma.storeIssue.findMany({
    where: { ...orgScope(context), createdAt: { gte: since } },
    select: {
      wardId: true,
      ward: { select: { name: true } },
      lines: {
        select: {
          quantity: true,
          item: { select: { unitCost: true } },
        },
      },
    },
  })

  const byWard = new Map<string, { wardId: string; ward: string; value: number; lines: number }>()
  for (const issue of issues) {
    const key = issue.wardId ?? "unassigned"
    const current = byWard.get(key) ?? {
      wardId: key,
      ward: issue.ward?.name ?? "Central store",
      value: 0,
      lines: 0,
    }
    for (const line of issue.lines) {
      current.value += num(line.item.unitCost) * line.quantity
      current.lines += 1
    }
    byWard.set(key, current)
  }

  return [...byWard.values()].sort((a, b) => b.value - a.value)
}

export async function listWardOptions(context: SessionContext) {
  return prisma.ward.findMany({
    where: facilityScope(context),
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })
}

export async function listBedOptions(context: SessionContext) {
  const beds = await prisma.bed.findMany({
    where: { ward: facilityScope(context) },
    orderBy: [{ ward: { name: "asc" } }, { code: "asc" }],
    select: { id: true, code: true, status: true, wardId: true, ward: { select: { name: true } } },
  })
  return beds.map((bed) => ({
    id: bed.id,
    wardId: bed.wardId,
    status: bed.status,
    label: `${bed.ward.name} · ${bed.code}`,
  }))
}

export async function listFacilityDepartments(context: SessionContext) {
  return prisma.department.findMany({
    where: { facilityId: context.facilityId ?? "" },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })
}

import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { PRIORITY_RANK, isServiceDue, num, sortWorkQueue } from "@/lib/operations/rules"

function facilityScope(context: SessionContext) {
  return { facilityId: context.facilityId ?? "" }
}

export async function listAssets(
  context: SessionContext,
  filter: { q?: string; category?: string; status?: string } = {}
) {
  return prisma.asset.findMany({
    where: {
      ...facilityScope(context),
      ...(filter.category ? { category: filter.category } : {}),
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(filter.q
        ? {
            OR: [
              { code: { contains: filter.q } },
              { name: { contains: filter.q } },
              { serialNo: { contains: filter.q } },
            ],
          }
        : {}),
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    take: 200,
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      manufacturer: true,
      model: true,
      serialNo: true,
      location: true,
      status: true,
      lastServicedAt: true,
      nextServiceDue: true,
      serviceIntervalMonths: true,
      warrantyUntil: true,
      cost: true,
      ward: { select: { name: true } },
      _count: { select: { requests: true } },
    },
  })
}

export async function listAssetOptions(context: SessionContext) {
  const assets = await prisma.asset.findMany({
    where: { ...facilityScope(context), status: { not: "RETIRED" } },
    orderBy: { name: "asc" },
    take: 300,
    select: { id: true, code: true, name: true, location: true },
  })
  return assets.map((asset) => ({
    ...asset,
    label: `${asset.name} (${asset.code})`,
  }))
}

export async function listMaintenanceRequests(
  context: SessionContext,
  filter: { status?: string; kind?: string } = {}
) {
  const requests = await prisma.maintenanceRequest.findMany({
    where: {
      ...facilityScope(context),
      ...(filter.status === "open"
        ? { status: { in: ["REPORTED", "TRIAGED", "IN_PROGRESS", "ON_HOLD"] } }
        : filter.status
          ? { status: filter.status as never }
          : {}),
      ...(filter.kind ? { kind: filter.kind as never } : {}),
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 150,
    select: {
      id: true,
      requestNo: true,
      title: true,
      description: true,
      kind: true,
      status: true,
      priority: true,
      location: true,
      startedAt: true,
      resolvedAt: true,
      closedAt: true,
      resolution: true,
      cost: true,
      downtimeMinutes: true,
      createdAt: true,
      asset: { select: { id: true, code: true, name: true } },
      ward: { select: { name: true } },
      reportedBy: { select: { name: true } },
      assignedTo: { select: { id: true, name: true } },
    },
  })

  return requests
}

/** The technician's queue: open jobs, most urgent and oldest first. */
export async function getMaintenanceQueue(context: SessionContext) {
  const requests = await prisma.maintenanceRequest.findMany({
    where: {
      ...facilityScope(context),
      status: { in: ["REPORTED", "TRIAGED", "IN_PROGRESS", "ON_HOLD"] },
    },
    take: 150,
    select: {
      id: true,
      requestNo: true,
      title: true,
      kind: true,
      status: true,
      priority: true,
      location: true,
      createdAt: true,
      asset: { select: { code: true, name: true } },
      ward: { select: { name: true } },
      assignedTo: { select: { name: true } },
    },
  })
  return sortWorkQueue(requests)
}

export async function getMaintenanceSummary(context: SessionContext) {
  const [assets, requests] = await Promise.all([
    prisma.asset.findMany({
      where: { ...facilityScope(context) },
      select: { id: true, status: true, nextServiceDue: true, cost: true },
    }),
    prisma.maintenanceRequest.findMany({
      where: { ...facilityScope(context) },
      select: {
        status: true,
        priority: true,
        kind: true,
        downtimeMinutes: true,
        createdAt: true,
        resolvedAt: true,
      },
    }),
  ])

  const now = new Date()
  const open = requests.filter((request) =>
    ["REPORTED", "TRIAGED", "IN_PROGRESS", "ON_HOLD"].includes(request.status)
  )
  const resolved = requests.filter((request) => request.resolvedAt)
  const avgDowntime =
    resolved.length === 0
      ? 0
      : Math.round(
          resolved.reduce((sum, request) => sum + (request.downtimeMinutes ?? 0), 0) /
            resolved.length
        )

  return {
    assets: assets.length,
    inService: assets.filter((asset) => asset.status === "IN_SERVICE").length,
    down: assets.filter(
      (asset) => asset.status === "UNDER_MAINTENANCE" || asset.status === "OUT_OF_SERVICE"
    ).length,
    serviceDue: assets.filter((asset) => isServiceDue(asset, now, 0)).length,
    serviceDueSoon: assets.filter((asset) => isServiceDue(asset, now, 30)).length,
    open: open.length,
    urgent: open.filter((request) => request.priority === "URGENT").length,
    preventive: open.filter((request) => request.kind === "PREVENTIVE").length,
    resolvedThisWeek: resolved.filter(
      (request) => now.getTime() - (request.resolvedAt?.getTime() ?? 0) < 7 * 86_400_000
    ).length,
    avgDowntime,
    estateValue: assets.reduce((sum, asset) => sum + num(asset.cost), 0),
  }
}

/** Assets whose preventive visit is due, worst first. */
export async function listServiceDue(context: SessionContext, withinDays = 30) {
  const assets = await prisma.asset.findMany({
    where: {
      ...facilityScope(context),
      status: { notIn: ["RETIRED"] as never },
      nextServiceDue: { not: null },
    },
    orderBy: { nextServiceDue: "asc" },
    take: 100,
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      status: true,
      location: true,
      lastServicedAt: true,
      nextServiceDue: true,
      serviceIntervalMonths: true,
      ward: { select: { name: true } },
    },
  })

  const now = new Date()
  return assets
    .filter((asset) => isServiceDue(asset, now, withinDays))
    .map((asset) => ({
      ...asset,
      overdue: isServiceDue(asset, now, 0),
      daysLeft: asset.nextServiceDue
        ? Math.round((asset.nextServiceDue.getTime() - now.getTime()) / 86_400_000)
        : null,
    }))
}

/** Ward and facility location options for the report form. */
export async function listMaintenanceWards(context: SessionContext) {
  return prisma.ward.findMany({
    where: facilityScope(context),
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })
}

export async function listMaintenanceStaff(context: SessionContext) {
  return prisma.user.findMany({
    where: {
      organizationId: context.organizationId ?? "",
      isActive: true,
      roles: {
        some: { role: { permissions: { some: { permission: { key: "maintenance:manage" } } } } },
      },
    },
    orderBy: { name: "asc" },
    take: 60,
    select: { id: true, name: true, designation: true },
  })
}

/** Triage order for the board: urgent first. */
export const PRIORITY_ORDER = PRIORITY_RANK

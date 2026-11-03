"use server"

/**
 * Biomedical and facilities maintenance.
 *
 * The rules that matter:
 *
 *   • The asset register is the price list of the estate: every machine carries
 *     its purchase cost, its warranty and — when a service interval is set — a
 *     `nextServiceDue` date derived from the last service, never typed in.
 *   • A request and its asset move together. Starting work puts the machine
 *     `UNDER_MAINTENANCE`, resolving it puts it back `IN_SERVICE`, and only a
 *     resolution can close a job, so downtime is measured between two real
 *     events rather than estimated.
 *   • Preventive work resets the clock: resolving a `PREVENTIVE` job stamps
 *     `lastServicedAt` and rolls `nextServiceDue` forward.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import { downtimeMinutes, nextServiceDate } from "@/lib/operations/rules"
import {
  assetSchema,
  maintenanceActionSchema,
  maintenanceRequestSchema,
} from "@/lib/validation/operations"

function revalidateMaintenance() {
  revalidatePath("/maintenance")
  revalidatePath("/maintenance/assets")
  revalidatePath("/dashboard")
}

export const upsertAsset = protectedAction<unknown, { id: string; code: string }>(
  "maintenance:manage",
  async (context, input) => {
    const parsed = assetSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const clash = await prisma.asset.findFirst({
      where: {
        organizationId: context.organizationId,
        code: data.code,
        ...(data.id ? { id: { not: data.id } } : {}),
      },
      select: { id: true, name: true },
    })
    if (clash) {
      return actionError(`Asset code ${data.code} is already used by ${clash.name}.`, {
        code: "CONFLICT",
      })
    }

    const lastServicedAt = data.lastServicedAtISO ? new Date(data.lastServicedAtISO) : null
    const payload = {
      organizationId: context.organizationId,
      facilityId: context.facilityId,
      code: data.code.toUpperCase(),
      name: data.name,
      category: data.category,
      manufacturer: data.manufacturer || null,
      model: data.model || null,
      serialNo: data.serialNo || null,
      location: data.location || null,
      wardId: data.wardId || null,
      purchasedAt: data.purchasedAtISO ? new Date(data.purchasedAtISO) : null,
      warrantyUntil: data.warrantyUntilISO ? new Date(data.warrantyUntilISO) : null,
      serviceIntervalMonths: data.serviceIntervalMonths ?? null,
      lastServicedAt,
      // The next visit is arithmetic, not a separate decision.
      nextServiceDue: nextServiceDate(lastServicedAt, data.serviceIntervalMonths ?? null),
      status: data.status,
      cost: data.cost,
      notes: data.notes || null,
    }

    const asset = data.id
      ? await prisma.asset.update({ where: { id: data.id }, data: payload })
      : await prisma.asset.create({ data: payload })

    revalidateMaintenance()
    return actionOk({ id: asset.id, code: asset.code }, `${asset.name} saved`)
  }
)

export const reportMaintenanceIssue = protectedAction<
  unknown,
  { id: string; requestNo: string }
>("maintenance:manage", async (context, input) => {
  const parsed = maintenanceRequestSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data
  if (!context.organizationId || !context.facilityId) {
    return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
  }

  const asset = data.assetId
    ? await prisma.asset.findFirst({
        where: { id: data.assetId, organizationId: context.organizationId },
        select: { id: true, code: true, name: true, status: true },
      })
    : null
  if (data.assetId && !asset) return actionError("Asset not found.", { code: "NOT_FOUND" })

  const request = await prisma.$transaction(async (tx) => {
    const sequence = await consumeSequence(tx as never, "maintenance.request")
    const created = await tx.maintenanceRequest.create({
      data: {
        requestNo: sequence.formatted,
        organizationId: context.organizationId!,
        facilityId: context.facilityId!,
        assetId: asset?.id ?? null,
        wardId: data.wardId || null,
        location: data.location || null,
        kind: data.kind as never,
        status: "REPORTED",
        priority: data.priority as never,
        title: data.title,
        description: data.description,
        reportedById: context.userId,
        assignedToId: data.assignedToId || null,
      },
      select: { id: true, requestNo: true },
    })

    // A machine with a reported fault is not trusted until someone says so.
    if (asset && data.priority === "URGENT" && asset.status === "IN_SERVICE") {
      await tx.asset.update({
        where: { id: asset.id },
        data: { status: "OUT_OF_SERVICE" },
      })
    }
    return created
  })

  revalidateMaintenance()
  return actionOk(
    { id: request.id, requestNo: request.requestNo },
    `${request.requestNo} reported`
  )
})

export const actOnMaintenanceRequest = protectedAction<
  unknown,
  { id: string; status: string; downtimeMinutes?: number | null }
>("maintenance:manage", async (context, input) => {
  const parsed = maintenanceActionSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const request = await prisma.maintenanceRequest.findFirst({
    where: { id: data.requestId, organizationId: context.organizationId ?? "" },
    select: {
      id: true,
      requestNo: true,
      status: true,
      kind: true,
      assetId: true,
      startedAt: true,
      resolvedAt: true,
      description: true,
      asset: { select: { id: true, serviceIntervalMonths: true } },
    },
  })
  if (!request) return actionError("Maintenance request not found.", { code: "NOT_FOUND" })
  if (request.status === "CLOSED" || request.status === "CANCELLED") {
    return actionError(`${request.requestNo} is already ${request.status.toLowerCase()}.`, {
      code: "CONFLICT",
    })
  }

  const now = new Date()

  if (data.action === "TRIAGE") {
    if (request.status !== "REPORTED") {
      return actionError("Only a newly reported job can be triaged.", { code: "CONFLICT" })
    }
    await prisma.maintenanceRequest.update({
      where: { id: request.id },
      data: {
        status: "TRIAGED",
        assignedToId: data.assignedToId || context.userId,
        priority: data.priority ?? undefined,
      },
    })
    revalidateMaintenance()
    return actionOk({ id: request.id, status: "TRIAGED" }, `${request.requestNo} triaged`)
  }

  if (data.action === "START") {
    if (request.status !== "TRIAGED" && request.status !== "ON_HOLD" && request.status !== "REPORTED") {
      return actionError("This job cannot be started from its current state.", { code: "CONFLICT" })
    }
    await prisma.$transaction(async (tx) => {
      await tx.maintenanceRequest.update({
        where: { id: request.id },
        data: {
          status: "IN_PROGRESS",
          startedAt: request.startedAt ?? now,
          assignedToId: data.assignedToId || undefined,
        },
      })
      if (request.assetId) {
        await tx.asset.update({
          where: { id: request.assetId },
          data: { status: "UNDER_MAINTENANCE" },
        })
      }
    })
    revalidateMaintenance()
    return actionOk({ id: request.id, status: "IN_PROGRESS" }, `${request.requestNo} started`)
  }

  if (data.action === "HOLD") {
    if (request.status !== "IN_PROGRESS") {
      return actionError("Only work in progress can be put on hold.", { code: "CONFLICT" })
    }
    await prisma.maintenanceRequest.update({
      where: { id: request.id },
      data: {
        status: "ON_HOLD",
        description: data.note
          ? `${request.description}\n\nOn hold: ${data.note}`
          : request.description,
      },
    })
    revalidateMaintenance()
    return actionOk({ id: request.id, status: "ON_HOLD" }, `${request.requestNo} on hold`)
  }

  if (data.action === "RESOLVE") {
    if (request.status !== "IN_PROGRESS" && request.status !== "ON_HOLD" && request.status !== "TRIAGED") {
      return actionError("This job cannot be resolved from its current state.", { code: "CONFLICT" })
    }
    if (!data.resolution && !data.note) {
      return actionError("Record what was done before resolving the job.", { code: "VALIDATION" })
    }
    const startedAt = request.startedAt ?? now
    const downtime = downtimeMinutes({ startedAt, resolvedAt: now })

    await prisma.$transaction(async (tx) => {
      await tx.maintenanceRequest.update({
        where: { id: request.id },
        data: {
          status: "RESOLVED",
          startedAt,
          resolvedAt: now,
          resolution: data.resolution || data.note || null,
          cost: data.cost ?? 0,
          downtimeMinutes: downtime,
        },
      })
      if (request.assetId) {
        const asset = request.asset
        // A preventive visit is what restarts the service clock.
        if (request.kind === "PREVENTIVE" || request.kind === "CALIBRATION") {
          await tx.asset.update({
            where: { id: request.assetId },
            data: {
              status: "IN_SERVICE",
              lastServicedAt: now,
              nextServiceDue: nextServiceDate(now, asset?.serviceIntervalMonths ?? null),
            },
          })
        } else {
          await tx.asset.update({
            where: { id: request.assetId },
            data: { status: "IN_SERVICE" },
          })
        }
      }
    })
    revalidateMaintenance()
    return actionOk(
      { id: request.id, status: "RESOLVED", downtimeMinutes: downtime },
      `${request.requestNo} resolved${downtime !== null ? ` — ${downtime} min downtime` : ""}`
    )
  }

  if (data.action === "CLOSE") {
    if (request.status !== "RESOLVED") {
      return actionError("A job is closed after it is resolved.", { code: "CONFLICT" })
    }
    await prisma.maintenanceRequest.update({
      where: { id: request.id },
      data: { status: "CLOSED", closedAt: now },
    })
    revalidateMaintenance()
    return actionOk({ id: request.id, status: "CLOSED" }, `${request.requestNo} closed`)
  }

  // CANCEL — the fault was not real, or was fixed by a restart.
  await prisma.$transaction(async (tx) => {
    await tx.maintenanceRequest.update({
      where: { id: request.id },
      data: {
        status: "CANCELLED",
        closedAt: now,
        resolution: data.note || "Cancelled",
      },
    })
    if (request.assetId) {
      await tx.asset.update({
        where: { id: request.assetId },
        data: { status: "IN_SERVICE" },
      })
    }
  })
  revalidateMaintenance()
  return actionOk({ id: request.id, status: "CANCELLED" }, `${request.requestNo} cancelled`)
})

/** Rolls a preventive job forward for every asset whose service has come due. */
export const raisePreventiveJobs = protectedAction<
  unknown,
  { created: number; requestNos: string[] }
>("maintenance:manage", async (context) => {
  if (!context.organizationId || !context.facilityId) {
    return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
  }
  const now = new Date()

  const due = await prisma.asset.findMany({
    where: {
      organizationId: context.organizationId,
      facilityId: context.facilityId,
      status: { not: "RETIRED" },
      nextServiceDue: { not: null, lte: now },
      requests: {
        none: {
          kind: { in: ["PREVENTIVE", "CALIBRATION"] },
          status: { in: ["REPORTED", "TRIAGED", "IN_PROGRESS", "ON_HOLD"] },
        },
      },
    },
    select: { id: true, code: true, name: true, location: true, wardId: true },
  })

  const nos: string[] = []
  for (const asset of due) {
    const sequence = await consumeSequence(prisma as never, "maintenance.request")
    const created = await prisma.maintenanceRequest.create({
      data: {
        requestNo: sequence.formatted,
        organizationId: context.organizationId,
        facilityId: context.facilityId,
        assetId: asset.id,
        wardId: asset.wardId,
        location: asset.location,
        kind: "PREVENTIVE",
        status: "REPORTED",
        priority: "NORMAL",
        title: `Preventive service — ${asset.name}`,
        description: `Scheduled service for ${asset.code} (${asset.name}) is due.`,
        reportedById: context.userId,
      },
      select: { requestNo: true },
    })
    nos.push(created.requestNo)
  }

  revalidateMaintenance()
  return actionOk(
    { created: nos.length, requestNos: nos },
    nos.length === 0 ? "No preventive work is due" : `${nos.length} preventive job(s) raised`
  )
})

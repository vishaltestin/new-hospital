"use server"

/**
 * Housekeeping actions.
 *
 * The rules that matter:
 *
 *   • A bed that comes back into service does so through housekeeping, not
 *     through the ward board: `VERIFY` is what turns `CLEANING` into
 *     `AVAILABLE`, and only a completed job can be verified.
 *   • A job carries its own clock. The due time is derived from the task type
 *     (`housekeepingDue`), so a breach is a fact about the record rather than a
 *     colour on a screen.
 *   • One open job per bed: raising a second clean for the same bed while one is
 *     pending returns the job that already exists.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import { housekeepingDue } from "@/lib/operations/rules"
import {
  housekeepingActionSchema,
  housekeepingTaskSchema,
} from "@/lib/validation/operations"
import { withTx } from "@/lib/db/tx"

function revalidateHousekeeping() {
  revalidatePath("/housekeeping")
  revalidatePath("/ipd")
  revalidatePath("/ipd/wards")
  revalidatePath("/dashboard")
}

const CLOSED = ["DONE", "VERIFIED", "CANCELLED"]

export const createHousekeepingTask = protectedAction<unknown, { id: string; taskNo: string }>(
  "housekeeping:manage",
  async (context, input) => {
    const parsed = housekeepingTaskSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }
    if (!data.bedId && !data.wardId) {
      return actionError("Pick a bed or a ward for the job.", { code: "VALIDATION" })
    }

    if (data.bedId) {
      const open = await prisma.housekeepingTask.findFirst({
        where: {
          bedId: data.bedId,
          organizationId: context.organizationId,
          status: { notIn: CLOSED as never },
        },
        select: { id: true, taskNo: true },
      })
      if (open) {
        return actionOk(
          { id: open.id, taskNo: open.taskNo },
          `${open.taskNo} is already open for this bed`
        )
      }
    }

    const bed = data.bedId
      ? await prisma.bed.findFirst({
          where: { id: data.bedId, ward: { facilityId: context.facilityId } },
          select: { id: true, wardId: true, code: true, status: true },
        })
      : null
    if (data.bedId && !bed) return actionError("Bed not found.", { code: "NOT_FOUND" })

    const requestedAt = new Date()
    const task = await withTx(async (tx) => {
      const sequence = await consumeSequence(tx as never, "housekeeping.task")
      const created = await tx.housekeepingTask.create({
        data: {
          taskNo: sequence.formatted,
          organizationId: context.organizationId!,
          facilityId: context.facilityId!,
          wardId: bed?.wardId ?? data.wardId ?? null,
          bedId: bed?.id ?? null,
          type: data.type as never,
          priority: data.priority as never,
          requestedById: context.userId,
          assignedToId: data.assignedToId || null,
          requestedAt,
          dueAt: housekeepingDue(data.type, requestedAt),
          notes: data.notes || null,
        },
        select: { id: true, taskNo: true },
      })

      // A bed being cleaned is not a bed that can be allocated.
      if (bed && bed.status === "AVAILABLE") {
        await tx.bed.update({ where: { id: bed.id }, data: { status: "CLEANING" } })
      }
      return created
    })

    revalidateHousekeeping()
    return actionOk({ id: task.id, taskNo: task.taskNo }, `${task.taskNo} raised`)
  }
)

export const actOnHousekeepingTask = protectedAction<unknown, { id: string; status: string }>(
  "housekeeping:manage",
  async (context, input) => {
    const parsed = housekeepingActionSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const task = await prisma.housekeepingTask.findFirst({
      where: { id: data.taskId, organizationId: context.organizationId ?? "" },
      select: {
        id: true,
        taskNo: true,
        status: true,
        bedId: true,
        startedAt: true,
        completedAt: true,
        notes: true,
      },
    })
    if (!task) return actionError("Task not found.", { code: "NOT_FOUND" })
    if (task.status === "VERIFIED" || task.status === "CANCELLED") {
      return actionError(`${task.taskNo} is already ${task.status.toLowerCase()}.`, {
        code: "CONFLICT",
      })
    }

    const now = new Date()

    if (data.action === "START") {
      if (task.status !== "PENDING") {
        return actionError("Only a pending job can be started.", { code: "CONFLICT" })
      }
      const updated = await prisma.housekeepingTask.update({
        where: { id: task.id },
        data: {
          status: "IN_PROGRESS",
          startedAt: now,
          assignedToId: data.assignedToId || context.userId,
        },
        select: { id: true, status: true },
      })
      revalidateHousekeeping()
      return actionOk({ id: updated.id, status: updated.status }, `${task.taskNo} started`)
    }

    if (data.action === "DONE") {
      if (task.status !== "IN_PROGRESS" && task.status !== "PENDING") {
        return actionError("That job is not in progress.", { code: "CONFLICT" })
      }
      const updated = await prisma.housekeepingTask.update({
        where: { id: task.id },
        data: {
          status: "DONE",
          startedAt: task.startedAt ?? now,
          completedAt: now,
          completedById: context.userId,
          notes: data.notes ? `${task.notes ? `${task.notes}\n` : ""}${data.notes}` : task.notes,
        },
        select: { id: true, status: true },
      })
      revalidateHousekeeping()
      return actionOk({ id: updated.id, status: updated.status }, `${task.taskNo} cleaned`)
    }

    if (data.action === "VERIFY") {
      if (task.status !== "DONE") {
        return actionError("A job must be completed before it is verified.", { code: "CONFLICT" })
      }
      await withTx(async (tx) => {
        await tx.housekeepingTask.update({
          where: { id: task.id },
          data: { status: "VERIFIED", verifiedAt: now },
        })
        if (task.bedId) {
          // The room is only allocatable once the work is signed off.
          await tx.bed.update({ where: { id: task.bedId }, data: { status: "AVAILABLE" } })
        }
      })
      revalidateHousekeeping()
      return actionOk({ id: task.id, status: "VERIFIED" }, `${task.taskNo} verified — bed is ready`)
    }

    const updated = await prisma.housekeepingTask.update({
      where: { id: task.id },
      data: { status: "CANCELLED", notes: data.notes || task.notes },
      select: { id: true, status: true },
    })
    revalidateHousekeeping()
    return actionOk({ id: updated.id, status: updated.status }, `${task.taskNo} cancelled`)
  }
)

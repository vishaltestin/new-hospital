import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import {
  HOUSEKEEPING_SLA_MINUTES,
  PRIORITY_RANK,
  housekeepingMinutes,
  isHousekeepingOverdue,
} from "@/lib/operations/rules"

function facilityScope(context: SessionContext) {
  return { facilityId: context.facilityId ?? "" }
}

export async function listHousekeepingTasks(
  context: SessionContext,
  filter: { status?: string; wardId?: string; type?: string } = {}
) {
  const tasks = await prisma.housekeepingTask.findMany({
    where: {
      ...facilityScope(context),
      ...(filter.status === "open"
        ? { status: { in: ["PENDING", "IN_PROGRESS", "DONE"] } }
        : filter.status
          ? { status: filter.status as never }
          : {}),
      ...(filter.wardId ? { wardId: filter.wardId } : {}),
      ...(filter.type ? { type: filter.type as never } : {}),
    },
    orderBy: [{ status: "asc" }, { requestedAt: "asc" }],
    take: 150,
    select: {
      id: true,
      taskNo: true,
      type: true,
      status: true,
      priority: true,
      requestedAt: true,
      dueAt: true,
      startedAt: true,
      completedAt: true,
      verifiedAt: true,
      notes: true,
      wardId: true,
      bedId: true,
      ward: { select: { id: true, name: true } },
      bed: { select: { id: true, code: true, status: true } },
      requestedBy: { select: { name: true } },
      assignedTo: { select: { id: true, name: true } },
      completedBy: { select: { name: true } },
    },
  })

  const now = new Date()
  return tasks.map((task) => ({
    ...task,
    overdue: isHousekeepingOverdue(task, now),
    minutes: housekeepingMinutes(task),
    slaMinutes: HOUSEKEEPING_SLA_MINUTES[task.type] ?? 60,
  }))
}

/** The cleaner's queue: open jobs, urgent and oldest first. */
export async function getHousekeepingQueue(context: SessionContext) {
  const tasks = await listHousekeepingTasks(context, { status: "open" })
  // Urgent first, then the job that has been waiting longest.
  return tasks
    .filter((task) => task.status !== "DONE")
    .sort((a, b) => {
      const rank = (PRIORITY_RANK[a.priority] ?? 5) - (PRIORITY_RANK[b.priority] ?? 5)
      if (rank !== 0) return rank
      return a.requestedAt.getTime() - b.requestedAt.getTime()
    })
}

export async function getHousekeepingSummary(context: SessionContext) {
  const tasks = await listHousekeepingTasks(context, {})
  const now = new Date()
  const open = tasks.filter((task) => task.status === "PENDING" || task.status === "IN_PROGRESS")
  const awaitingSignOff = tasks.filter((task) => task.status === "DONE")

  return {
    pending: tasks.filter((task) => task.status === "PENDING").length,
    inProgress: tasks.filter((task) => task.status === "IN_PROGRESS").length,
    awaitingSignOff: awaitingSignOff.length,
    overdue: open.filter((task) => task.overdue).length,
    doneToday: tasks.filter(
      (task) =>
        task.completedAt &&
        task.completedAt.toDateString() === now.toDateString()
    ).length,
    bedsWaiting: new Set(open.filter((task) => task.bedId).map((task) => task.bedId)).size,
  }
}

/** Beds that are clean but not yet signed off, and rooms already released. */
export async function getBedReadiness(context: SessionContext) {
  const beds = await prisma.bed.findMany({
    where: { ward: facilityScope(context) },
    orderBy: [{ ward: { name: "asc" } }, { code: "asc" }],
    select: {
      id: true,
      code: true,
      status: true,
      ward: { select: { id: true, name: true } },
      housekeepingTasks: {
        where: { status: { in: ["PENDING", "IN_PROGRESS", "DONE"] } },
        orderBy: { requestedAt: "desc" },
        take: 1,
        select: { id: true, taskNo: true, status: true, dueAt: true, type: true },
      },
    },
  })

  return {
    cleaning: beds.filter((bed) => bed.status === "CLEANING"),
    blocked: beds.filter((bed) => bed.status === "BLOCKED"),
    available: beds.filter((bed) => bed.status === "AVAILABLE").length,
    occupied: beds.filter((bed) => bed.status === "OCCUPIED").length,
    rows: beds.filter((bed) => bed.status === "CLEANING" || bed.status === "BLOCKED"),
  }
}

export async function listHousekeepingWards(context: SessionContext) {
  return prisma.ward.findMany({
    where: facilityScope(context),
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
  })
}

/** Housekeeping staff, for assignment. */
export async function listHousekeepingStaff(context: SessionContext) {
  const users = await prisma.user.findMany({
    where: {
      organizationId: context.organizationId ?? "",
      isActive: true,
      roles: { some: { role: { permissions: { some: { permission: { key: "housekeeping:manage" } } } } } },
    },
    orderBy: { name: "asc" },
    take: 60,
    select: { id: true, name: true, designation: true },
  })
  return users
}

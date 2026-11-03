import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"

/**
 * Notifications are per-person, so — unlike almost every other query module in
 * this codebase — these are scoped by `userId`, not by facility or organisation.
 * A notification is a private message; the bell must never show someone else's.
 */

export interface NotificationView {
  id: string
  type: "INFO" | "TASK" | "ALERT" | "APPROVAL" | "SYSTEM"
  title: string
  body: string
  link: string | null
  entity: string | null
  entityId: string | null
  read: boolean
  createdAt: Date
  readAt: Date | null
  from: string | null
}

export type NotificationFilter = "all" | "unread"

export interface NotificationList {
  items: NotificationView[]
  unread: number
  total: number
}

export async function listNotifications(
  context: SessionContext,
  options: { filter?: NotificationFilter; limit?: number } = {}
): Promise<NotificationList> {
  const filter = options.filter ?? "all"
  const limit = Math.min(options.limit ?? 100, 200)
  const where = {
    userId: context.userId,
    ...(filter === "unread" ? { readAt: null } : {}),
  }

  const [rows, unread, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        link: true,
        entity: true,
        entityId: true,
        readAt: true,
        createdAt: true,
        createdBy: { select: { name: true } },
      },
    }),
    prisma.notification.count({ where: { userId: context.userId, readAt: null } }),
    prisma.notification.count({ where: { userId: context.userId } }),
  ])

  return {
    items: rows.map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body,
      link: row.link,
      entity: row.entity,
      entityId: row.entityId,
      read: row.readAt !== null,
      createdAt: row.createdAt,
      readAt: row.readAt,
      from: row.createdBy?.name ?? null,
    })),
    unread,
    total,
  }
}

export async function getUnreadCount(userId: string): Promise<number> {
  return prisma.notification.count({ where: { userId, readAt: null } })
}

/** What the topbar bell needs: a count and the newest few, nothing more. */
export async function getNotificationSummary(context: SessionContext) {
  const [recent, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: context.userId },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        type: true,
        title: true,
        link: true,
        readAt: true,
        createdAt: true,
      },
    }),
    getUnreadCount(context.userId),
  ])

  return {
    unread,
    items: recent.map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      link: row.link,
      read: row.readAt !== null,
      createdAt: row.createdAt,
    })),
  }
}

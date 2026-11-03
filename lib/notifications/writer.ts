import type { NotificationType } from "@/generated/prisma/enums"

import { prisma, type Db, type Tx } from "@/lib/prisma"

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Notification writer.
 *
 * Deliberately *not* a `"use server"` module: domain actions import this inside
 * their own transactions, so a notification is written in the same commit as the
 * thing it describes. If the lab verification rolls back, so does the bell.
 *
 * Nothing here throws into the caller's happy path — a failed notification must
 * never fail a clinical or financial write. Call `emitQuietly` from action code.
 * ─────────────────────────────────────────────────────────────────────────────
 */

/** The sliver of the client these helpers need — works for `prisma` or a `tx`. */
type Client = Pick<Db | Tx, "notification" | "userRole">

export interface NotificationInput {
  organizationId?: string | null
  facilityId?: string | null
  userId: string
  type?: NotificationType
  title: string
  body: string
  /** Where clicking the notification should take the reader. */
  link?: string | null
  entity?: string | null
  entityId?: string | null
  createdById?: string | null
}

export interface RoleNotificationInput extends Omit<NotificationInput, "userId"> {
  /** Role slug, e.g. `"pharmacist"` — every active user holding it is notified. */
  roleSlug: string
}

export async function emitNotification(
  input: NotificationInput,
  client: Client = prisma
) {
  return client.notification.create({
    data: {
      organizationId: input.organizationId ?? null,
      facilityId: input.facilityId ?? null,
      userId: input.userId,
      type: input.type ?? "INFO",
      title: input.title.slice(0, 180),
      body: input.body,
      link: input.link ?? null,
      entity: input.entity ?? null,
      entityId: input.entityId ?? null,
      createdById: input.createdById ?? null,
    },
  })
}

/** Fans one message out to every active holder of a role. */
export async function emitForRole(
  input: RoleNotificationInput,
  client: Client = prisma
): Promise<number> {
  const holders = await client.userRole.findMany({
    where: {
      role: { slug: input.roleSlug },
      user: { isActive: true, status: "ACTIVE" },
    },
    select: { userId: true },
  })

  if (holders.length === 0) return 0

  await client.notification.createMany({
    data: holders.map((holder) => ({
      organizationId: input.organizationId ?? null,
      facilityId: input.facilityId ?? null,
      userId: holder.userId,
      type: input.type ?? "INFO",
      title: input.title.slice(0, 180),
      body: input.body,
      link: input.link ?? null,
      entity: input.entity ?? null,
      entityId: input.entityId ?? null,
      createdById: input.createdById ?? null,
    })),
  })

  return holders.length
}

/**
 * Best-effort variant for business logic that must not fail because a bell
 * could not be rung. Swallows and logs.
 */
export async function emitQuietly(
  input: NotificationInput,
  client: Client = prisma
): Promise<void> {
  try {
    await emitNotification(input, client)
  } catch (error) {
    console.error("[notifications] could not deliver", input.title, error)
  }
}

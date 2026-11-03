"use server"

/**
 * Notification actions.
 *
 * Everyone signed in can mark their own notifications read — hence
 * `authenticatedAction` rather than `protectedAction`: no extra permission is
 * involved, but the row is still scoped by `userId` so one person cannot mark
 * another's items read by guessing an id.
 */
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { authenticatedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"

const idOnly = z.object({ id: z.string().min(10).max(40) })

function revalidateBell() {
  revalidatePath("/notifications")
  revalidatePath("/", "layout")
}

export const markNotificationReadAction = authenticatedAction(
  async (context, input: unknown) => {
    const parsed = idOnly.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const result = await prisma.notification.updateMany({
      where: { id: parsed.data.id, userId: context.userId, readAt: null },
      data: { readAt: new Date() },
    })

    if (result.count === 0) {
      return actionError("That notification is already read or not yours.", {
        code: "NOT_FOUND",
      })
    }

    revalidateBell()
    return actionOk({ id: parsed.data.id })
  }
)

export const markNotificationUnreadAction = authenticatedAction(
  async (context, input: unknown) => {
    const parsed = idOnly.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const result = await prisma.notification.updateMany({
      where: { id: parsed.data.id, userId: context.userId, readAt: { not: null } },
      data: { readAt: null },
    })

    if (result.count === 0) {
      return actionError("That notification is already unread or not yours.", {
        code: "NOT_FOUND",
      })
    }

    revalidateBell()
    return actionOk({ id: parsed.data.id })
  }
)

export const markAllNotificationsReadAction = authenticatedAction(async (context) => {
  const result = await prisma.notification.updateMany({
    where: { userId: context.userId, readAt: null },
    data: { readAt: new Date() },
  })

  revalidateBell()
  return actionOk({ count: result.count })
})

/**
 * A person may clear their own *read* notifications. Unread ones are left alone
 * — a bell cannot be emptied by accident.
 */
export const clearReadNotificationsAction = authenticatedAction(async (context) => {
  const result = await prisma.notification.deleteMany({
    where: { userId: context.userId, readAt: { not: null } },
  })

  revalidateBell()
  return actionOk({ count: result.count })
})

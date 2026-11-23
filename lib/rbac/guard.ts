import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { getSessionContext, type SessionContext } from "@/lib/auth/session"
import { requestMeta, runWithActor } from "@/lib/audit/context"
import { prismaBase } from "@/lib/prisma-base"
import { type ActionResult } from "@/lib/result"
import {
  ForbiddenError,
  UnauthenticatedError,
  toActionFailure,
} from "@/lib/errors"
import { lockKeysFrom, withEntityLocks } from "@/lib/db/entity-lock"

/**
 * Server-component guard: requires a session, redirecting to /login with a
 * return path when absent.
 */
export async function requireSession(
  nextPath?: string
): Promise<SessionContext> {
  const context = await getSessionContext()

  if (!context) {
    // The proxy already turned away requests with no session cookie, so
    // reaching here means the cookie exists but is no longer valid. `reason`
    // tells the proxy to clear it (and the login page to say why).
    const target = nextPath
      ? `/login?reason=expired&callbackUrl=${encodeURIComponent(nextPath)}`
      : "/login?reason=expired"
    redirect(target)
  }

  return context
}

/**
 * Server-component guard: requires a specific permission. Renders the
 * /forbidden page (with the attempted resource) when the user lacks it, and
 * records the denial in the audit trail.
 */
export async function requirePermission(
  permission: string,
  options: { nextPath?: string; redirectTo?: string } = {}
): Promise<SessionContext> {
  const context = await requireSession(options.nextPath)

  if (!context.can(permission)) {
    await recordDenial(context, permission, options.redirectTo ?? null)
    redirect(`/forbidden?denied=${encodeURIComponent(permission)}`)
  }

  return context
}

/** True/false variant for conditional UI without redirecting. */
export async function hasPermission(permission: string): Promise<boolean> {
  const context = await getSessionContext()
  return Boolean(context?.can(permission))
}

async function recordDenial(
  context: SessionContext,
  permission: string,
  path: string | null
): Promise<void> {
  try {
    const requestHeaders = await headers()
    const meta = requestMeta(requestHeaders)

    await prismaBase.auditLog.create({
      data: {
        actorId: context.userId,
        actorEmail: context.email,
        actorName: context.name,
        actorRoles: context.roles.map((role) => role.slug).join(","),
        organizationId: context.organizationId,
        facilityId: context.facilityId,
        action: "PERMISSION_DENIED",
        entity: "Permission",
        summary: `Denied "${permission}"`,
        path,
        ...meta,
      },
    })
  } catch (error) {
    console.error("[rbac] failed to record permission denial", error)
  }
}

/**
 * Wraps a server action with authentication, authorisation, audit attribution
 * and uniform error handling. Every mutating action in the app goes through
 * this so there is exactly one place where policy is enforced.
 *
 *   export const createPatient = protectedAction("patient:create", async (ctx, input) => { … })
 */
export function protectedAction<TInput, TOutput>(
  permission: string | string[],
  handler: (
    context: SessionContext,
    input: TInput
  ) => Promise<ActionResult<TOutput>>
): (input: TInput) => Promise<ActionResult<TOutput>> {
  return guardedAction(
    Array.isArray(permission) ? permission : [permission],
    handler
  )
}

/**
 * Like `protectedAction`, but any signed-in user may call it (e.g. changing
 * your own password, marking a notification read). Session and audit context are
 * still enforced.
 */
export function authenticatedAction<TInput, TOutput>(
  handler: (
    context: SessionContext,
    input: TInput
  ) => Promise<ActionResult<TOutput>>
): (input: TInput) => Promise<ActionResult<TOutput>> {
  return guardedAction(null, handler)
}

function guardedAction<TInput, TOutput>(
  required: string[] | null,
  handler: (
    context: SessionContext,
    input: TInput
  ) => Promise<ActionResult<TOutput>>
): (input: TInput) => Promise<ActionResult<TOutput>> {
  return async (input: TInput): Promise<ActionResult<TOutput>> => {
    try {
      const context = await getSessionContext()

      if (!context) {
        throw new UnauthenticatedError()
      }

      const allowed =
        required === null || required.some((key) => context.can(key))
      if (!allowed && required) {
        await recordDenial(context, required.join(" | "), null)
        throw new ForbiddenError(
          `You need the "${required[0]}" permission to do that.`
        )
      }

      const requestHeaders = await headers()
      const meta = requestMeta(requestHeaders)

      return await runWithActor(
        {
          actorId: context.userId,
          actorEmail: context.email,
          actorName: context.name,
          actorRoles: context.roles.map((role) => role.slug).join(","),
          organizationId: context.organizationId,
          facilityId: context.facilityId,
          departmentId: context.departmentId,
          ...meta,
        },
        // Serialise concurrent submissions that touch the same records, so
        // every state check inside the handler sees committed reality.
        () => withEntityLocks(lockKeysFrom(input), () => handler(context, input))
      )
    } catch (error) {
      return toActionFailure(error)
    }
  }
}

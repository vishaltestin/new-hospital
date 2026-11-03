import { AsyncLocalStorage } from "node:async_hooks"

export interface AuditActor {
  actorId?: string | null
  actorEmail?: string | null
  actorName?: string | null
  actorRoles?: string | null
  organizationId?: string | null
  facilityId?: string | null
  departmentId?: string | null
  ipAddress?: string | null
  userAgent?: string | null
  requestId?: string | null
  path?: string | null
}

/**
 * Request-scoped actor context. Server actions and route handlers wrap their
 * body in `runWithActor(...)`; the Prisma audit extension then attributes every
 * mutation automatically — no developer has to remember to log anything.
 */
export const auditStorage = new AsyncLocalStorage<AuditActor>()

export function runWithActor<T>(
  actor: AuditActor,
  fn: () => Promise<T>
): Promise<T> {
  return auditStorage.run(actor, fn)
}

export function currentActor(): AuditActor | undefined {
  return auditStorage.getStore()
}

export function requestMeta(headers: Headers) {
  return {
    ipAddress:
      headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      headers.get("x-real-ip") ??
      null,
    userAgent: headers.get("user-agent") ?? null,
    requestId: headers.get("x-request-id") ?? crypto.randomUUID(),
  }
}

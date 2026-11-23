import type { PrismaClient } from "@/generated/prisma/client"
import { currentActor } from "@/lib/audit/context"

/**
 * Fields that must never be written to the audit trail in clear text.
 */
const REDACTED_FIELDS = new Set([
  "passwordHash",
  "twoFactorSecret",
  "twoFactorRecoveryCodes",
  "nationalId",
  "tokenHash",
  "access_token",
  "refresh_token",
  "id_token",
])

const AUDITED_MODELS = new Set([
  "User",
  "Role",
  "RolePermission",
  "UserRole",
  "Permission",
  "Organization",
  "Facility",
  "Department",
  "Setting",
  "Patient",
  "NumberSequence",
  "Admission",
  "ClinicalNote",
  "Diagnosis",
  "ClinicalOrder",
  "Ward",
  "Bed",
  "LabSample",
  "LabOrderItem",
  "RadiologyStudy",
  "CriticalAlert",
  // Phase 4 — pharmacy
  "Drug",
  "DrugBatch",
  "StockMovement",
  "Prescription",
  "PrescriptionItem",
  "Dispense",
  // Phase 4 — blood bank
  "BloodDonor",
  "BloodUnit",
  "TransfusionRequest",
  "CrossMatch",
])

const MUTATIONS = new Set([
  "create",
  "createMany",
  "update",
  "updateMany",
  "delete",
  "deleteMany",
  "upsert",
])

/**
 * Makes an audit payload JSON-safe.
 *
 * Prisma hands back `Decimal` and `Date` instances; both are objects, so a naive
 * recursive copy turns a Decimal into `{ s, e, d, constructor: fn }` and the
 * AuditLog write then fails to serialise. Decimal therefore becomes a string,
 * Date an ISO string, and anything unrepresentable (functions, symbols) is
 * dropped rather than allowed to break the caller's mutation.
 */
function redact(value: unknown): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === "function" || typeof value === "symbol") return undefined
  if (typeof value === "bigint") return value.toString()
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(redact)
  if (typeof value === "object") {
    // Prisma Decimal (and anything else with toJSON + a numeric string value).
    const candidate = value as {
      toJSON?: () => unknown
      constructor?: { name?: string }
    }
    if (
      typeof candidate.toJSON === "function" &&
      candidate.constructor?.name === "Decimal"
    ) {
      return String(candidate)
    }
    const clone: Record<string, unknown> = {}
    for (const [key, nested] of Object.entries(
      value as Record<string, unknown>
    )) {
      if (key === "constructor") continue
      clone[key] = REDACTED_FIELDS.has(key) ? "[redacted]" : redact(nested)
    }
    return clone
  }
  return value
}

function summarise(model: string, operation: string, result: unknown): string {
  const label = model.replace(/([a-z])([A-Z])/g, "$1 $2")
  const verb =
    operation.startsWith("create") || operation === "upsert"
      ? "Created"
      : operation.startsWith("update")
        ? "Updated"
        : operation.startsWith("delete")
          ? "Deleted"
          : operation

  const row = (Array.isArray(result) ? result[0] : result) as Record<
    string,
    unknown
  > | null
  const descriptor =
    row && typeof row === "object"
      ? (row.name ?? row.mrn ?? row.email ?? row.key ?? row.slug ?? row.id)
      : undefined

  return descriptor
    ? `${verb} ${label} ${String(descriptor)}`
    : `${verb} ${label}`
}

/**
 * Prisma client extension that writes an AuditLog row for every mutation on an
 * audited model. Runs after the mutation succeeds, using the un-extended client
 * so it never recurses into itself.
 */
export function auditExtension(base: PrismaClient) {
  return {
    name: "audit-trail",
    query: {
      $allModels: {
        async $allOperations({
          model,
          operation,
          args,
          query,
        }: {
          model: string
          operation: string
          args: unknown
          query: (args: unknown) => Promise<unknown>
        }) {
          const shouldAudit =
            AUDITED_MODELS.has(model) && MUTATIONS.has(operation)
          if (!shouldAudit) return query(args)

          let before: unknown = null
          if (
            operation === "update" ||
            operation === "delete" ||
            operation === "upsert"
          ) {
            const where = (args as { where?: unknown })?.where
            if (where && !operation.endsWith("Many")) {
              try {
                before = await (
                  base as unknown as Record<
                    string,
                    { findUnique: (a: unknown) => Promise<unknown> }
                  >
                )[model.charAt(0).toLowerCase() + model.slice(1)]?.findUnique({
                  where,
                })
              } catch {
                before = null
              }
            }
          }

          const result = await query(args)

          const actor = currentActor()
          const action =
            operation.startsWith("create") || operation === "upsert"
              ? "CREATE"
              : operation.startsWith("update")
                ? "UPDATE"
                : "DELETE"

          const row = (Array.isArray(result) ? result[0] : result) as Record<
            string,
            unknown
          > | null
          const beforeRow = (before ?? null) as Record<string, unknown> | null

          let changedFields: string | null = null
          if (beforeRow && row && typeof row === "object") {
            changedFields =
              Object.keys(row)
                .filter(
                  (key) =>
                    JSON.stringify(row[key]) !== JSON.stringify(beforeRow[key])
                )
                .join(",") || null
          }

          try {
            await base.auditLog.create({
              data: {
                organizationId: actor?.organizationId ?? null,
                facilityId: actor?.facilityId ?? null,
                actorId: actor?.actorId ?? null,
                actorEmail: actor?.actorEmail ?? null,
                actorName: actor?.actorName ?? null,
                actorRoles: actor?.actorRoles ?? null,
                action,
                entity: model,
                entityId: row && typeof row.id === "string" ? row.id : null,
                summary: summarise(model, operation, result),
                before: beforeRow ? (redact(beforeRow) as never) : undefined,
                after: row ? (redact(row) as never) : undefined,
                changedFields,
                ipAddress: actor?.ipAddress ?? null,
                userAgent: actor?.userAgent ?? null,
                requestId: actor?.requestId ?? null,
                path: actor?.path ?? null,
                isPhiAccess: model === "Patient",
              },
            })
          } catch (error) {
            // Auditing must never break the business transaction, but it must be loud.
            console.error("[audit] failed to persist audit entry", error)
          }

          return result
        },
      },
    },
  }
}

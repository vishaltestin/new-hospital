import { prismaBase } from "@/lib/prisma-base"
import type { SessionContext } from "@/lib/auth/session"

/**
 * Records a Protected Health Information read. Called by pages that render a
 * patient chart so "who looked at whose record, and when" is answerable.
 *
 * Failures are swallowed deliberately: an audit write must never take down a
 * clinician's screen, but it is logged loudly for ops.
 */
export async function logPhiView(
  context: SessionContext,
  input: { patientId: string; entityLabel: string; path: string }
): Promise<void> {
  try {
    await prismaBase.auditLog.create({
      data: {
        actorId: context.userId,
        actorEmail: context.email,
        actorName: context.name,
        actorRoles: context.roles.map((role) => role.slug).join(","),
        organizationId: context.organizationId,
        facilityId: context.facilityId,
        action: "READ",
        entity: "Patient",
        entityId: input.patientId,
        summary: `Viewed ${input.entityLabel}`,
        path: input.path,
        isPhiAccess: true,
      },
    })
  } catch (error) {
    console.error("[audit] failed to record PHI access", error)
  }
}

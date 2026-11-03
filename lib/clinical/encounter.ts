import { consumeSequence } from "@/lib/sequences"
import type { Tx } from "@/lib/prisma"

/**
 * The encounter is the container every clinical fact hangs off.
 *
 * OPD visits get one when the doctor starts the consultation; admissions get one
 * when the patient is admitted (and may get further ones for consults or
 * procedures). Creating one is idempotent per appointment/admission so a double
 * click never produces two charts.
 */
export async function ensureEncounterInTx(
  tx: Tx,
  params: {
    organizationId: string
    facilityId: string
    patientId: string
    doctorProfileId?: string | null
    departmentId?: string | null
    appointmentId?: string | null
    admissionId?: string | null
    type?: "OPD" | "IPD" | "EMERGENCY" | "TELE"
    chiefComplaint?: string | null
    createdById?: string | null
  }
): Promise<{ id: string; encounterNo: string; created: boolean }> {
  if (params.appointmentId) {
    const existing = await tx.encounter.findUnique({
      where: { appointmentId: params.appointmentId },
      select: { id: true, encounterNo: true },
    })
    if (existing) return { ...existing, created: false }
  }

  if (params.admissionId && params.type === "IPD") {
    const existing = await tx.encounter.findFirst({
      where: { admissionId: params.admissionId, type: "IPD" },
      select: { id: true, encounterNo: true },
    })
    if (existing) return { ...existing, created: false }
  }

  const sequence = await consumeSequence(tx, "emr.encounter")

  const encounter = await tx.encounter.create({
    data: {
      encounterNo: sequence.formatted,
      organizationId: params.organizationId,
      facilityId: params.facilityId,
      patientId: params.patientId,
      doctorProfileId: params.doctorProfileId ?? null,
      departmentId: params.departmentId ?? null,
      appointmentId: params.appointmentId ?? null,
      admissionId: params.admissionId ?? null,
      type: params.type ?? "OPD",
      status: "IN_PROGRESS",
      chiefComplaint: params.chiefComplaint ?? null,
      createdById: params.createdById ?? null,
    },
    select: { id: true, encounterNo: true },
  })

  return { ...encounter, created: true }
}

/** Closes the encounter and stamps the end time once. */
export async function closeEncounterInTx(
  tx: Tx,
  params: { encounterId: string; at?: Date }
) {
  const at = params.at ?? new Date()
  const encounter = await tx.encounter.findUnique({
    where: { id: params.encounterId },
    select: { id: true, status: true },
  })
  if (!encounter || encounter.status === "CLOSED") return encounter

  return tx.encounter.update({
    where: { id: encounter.id },
    data: { status: "CLOSED", closedAt: at },
  })
}

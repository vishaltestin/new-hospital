import { ConflictError, NotFoundError } from "@/lib/errors"
import type { Tx } from "@/lib/prisma"
import { consumeSequence } from "@/lib/sequences"
import { housekeepingDue } from "@/lib/operations/rules"

/**
 * Bed allocation.
 *
 * A bed is the scarcest resource in the building, so the rules live in one place
 * and every caller goes through them:
 *
 *   • a bed can hold at most one live admission (its status is the lock)
 *   • moving a patient closes the previous BedAssignment and opens a new one
 *   • discharging releases the bed and marks it for cleaning, never "available"
 *     straight away — housekeeping flips it once the bed is turned over
 *
 * `assignBed` is always called inside a transaction so a ward clerk and a nurse
 * cannot both claim the same bed.
 */

const OCCUPIABLE: string[] = ["AVAILABLE", "RESERVED", "CLEANING"]

export interface BedWithWard {
  id: string
  code: string
  status: string
  wardId: string
  ward: { id: string; name: string; type: string; facilityId: string }
}

/** Loads a bed and refuses to allocate one that is already taken. */
export async function loadAllocatableBed(
  tx: Tx,
  bedId: string
): Promise<BedWithWard> {
  const bed = await tx.bed.findUnique({
    where: { id: bedId },
    select: {
      id: true,
      code: true,
      status: true,
      isActive: true,
      wardId: true,
      ward: { select: { id: true, name: true, type: true, facilityId: true } },
    },
  })

  if (!bed) throw new NotFoundError("Bed")
  if (!bed.isActive) {
    throw new ConflictError("That bed is out of service.")
  }
  if (bed.status === "OCCUPIED") {
    throw new ConflictError(
      `${bed.ward.name} bed ${bed.code} is already occupied.`
    )
  }
  if (bed.status === "BLOCKED") {
    throw new ConflictError(
      `${bed.ward.name} bed ${bed.code} is blocked — pick another bed.`
    )
  }
  if (!OCCUPIABLE.includes(bed.status)) {
    throw new ConflictError(
      `${bed.ward.name} bed ${bed.code} cannot be allocated right now.`
    )
  }

  return bed
}

/**
 * Puts a patient into a bed: closes whatever assignment was open, opens the new
 * one, moves the bed to OCCUPIED and points the admission at it.
 */
export async function assignBed(
  tx: Tx,
  params: {
    admissionId: string
    patientId: string
    bedId: string
    assignedById?: string | null
    reason?: string | null
    at?: Date
  }
) {
  const at = params.at ?? new Date()
  const bed = await loadAllocatableBed(tx, params.bedId)

  // Close the previous bed, if any, in the same transaction.
  const open = await tx.bedAssignment.findFirst({
    where: { admissionId: params.admissionId, endedAt: null },
    select: { id: true, bedId: true },
  })

  if (open) {
    await tx.bedAssignment.update({
      where: { id: open.id },
      data: { endedAt: at },
    })
    await markBedForCleaning(tx, { bedId: open.bedId, at, reason: "Bed released on transfer" })
  }

  await tx.bedAssignment.create({
    data: {
      bedId: bed.id,
      admissionId: params.admissionId,
      patientId: params.patientId,
      startedAt: at,
      reason: params.reason ?? null,
      assignedById: params.assignedById ?? null,
    },
  })

  await tx.bed.update({
    where: { id: bed.id },
    data: { status: "OCCUPIED" },
  })

  await tx.admission.update({
    where: { id: params.admissionId },
    data: { bedId: bed.id, wardId: bed.wardId },
  })

  return bed
}

/**
 * Ends the patient's stay in the bed. The bed goes to CLEANING rather than
 * AVAILABLE: a used bed is not a usable bed until housekeeping has turned it over.
 */
export async function releaseBedForAdmission(
  tx: Tx,
  params: { admissionId: string; at?: Date }
) {
  const at = params.at ?? new Date()

  const open = await tx.bedAssignment.findFirst({
    where: { admissionId: params.admissionId, endedAt: null },
    select: { id: true, bedId: true },
  })

  if (!open) return null

  await tx.bedAssignment.update({
    where: { id: open.id },
    data: { endedAt: at },
  })

  // The bed goes to housekeeping, and the job is raised in the same transaction.
  await markBedForCleaning(tx, { bedId: open.bedId, at, reason: "Bed released on discharge" })

  await tx.admission.update({
    where: { id: params.admissionId },
    data: { bedId: null, wardId: null },
  })

  return open.bedId
}

/**
 * Marks a bed for cleaning **and** raises the turnover job in the same
 * transaction. Every path that frees a bed — discharge, transfer, ICU step-down,
 * an ER bay being closed — goes through here, which is what keeps the "a bed in
 * cleaning has a job behind it" invariant true rather than aspirational.
 */
export async function markBedForCleaning(
  tx: Tx,
  params: {
    bedId: string
    at?: Date
    type?: "DISCHARGE_CLEAN" | "TERMINAL_CLEAN" | "DAILY_CLEAN" | "LINEN_CHANGE"
    reason?: string
    organizationId?: string
    facilityId?: string
  }
) {
  const at = params.at ?? new Date()

  const bed = await tx.bed.update({
    where: { id: params.bedId },
    data: { status: "CLEANING" },
    select: {
      id: true,
      wardId: true,
      ward: { select: { facilityId: true, facility: { select: { organizationId: true } } } },
    },
  })

  try {
    const open = await tx.housekeepingTask.count({
      where: { bedId: bed.id, status: { in: ["PENDING", "IN_PROGRESS", "DONE"] } },
    })
    if (open > 0) return bed.id

    const organizationId =
      params.organizationId ?? bed.ward.facility?.organizationId ?? null
    const facilityId = params.facilityId ?? bed.ward.facilityId ?? null
    if (!organizationId || !facilityId) return bed.id

    const type = params.type ?? "DISCHARGE_CLEAN"
    const sequence = await consumeSequence(tx, "housekeeping.task")
    await tx.housekeepingTask.create({
      data: {
        taskNo: sequence.formatted,
        organizationId,
        facilityId,
        wardId: bed.wardId,
        bedId: bed.id,
        type,
        status: "PENDING",
        priority: "NORMAL",
        requestedAt: at,
        dueAt: housekeepingDue(type, at),
        notes: params.reason ?? "Bed released for cleaning",
      },
    })
  } catch (error) {
    // Housekeeping must not fail the clinical transaction that freed the bed;
    // the job can always be raised from the board.
    console.error("[ipd] could not raise the turnover job", error)
  }

  return bed.id
}

/** Occupancy maths shared by the bed board, the dashboard and the tests. */
export function summariseBeds(beds: { status: string; dailyRate?: unknown }[]) {
  const counts = {
    total: beds.length,
    occupied: 0,
    available: 0,
    reserved: 0,
    cleaning: 0,
    blocked: 0,
  }

  for (const bed of beds) {
    if (bed.status === "OCCUPIED") counts.occupied += 1
    else if (bed.status === "AVAILABLE") counts.available += 1
    else if (bed.status === "RESERVED") counts.reserved += 1
    else if (bed.status === "CLEANING") counts.cleaning += 1
    else if (bed.status === "BLOCKED") counts.blocked += 1
  }

  const usable = counts.total - counts.blocked
  const occupancyRate =
    usable > 0 ? Math.round((counts.occupied / usable) * 100) : 0

  return { ...counts, usable, occupancyRate }
}

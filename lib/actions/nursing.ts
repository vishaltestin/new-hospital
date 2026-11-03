"use server"

/**
 * Nursing actions — the medication administration record, fluid balance and
 * shift handover.
 *
 * The rules that matter:
 *
 *   • The MAR is laid down from the prescription, not typed by the nurse. Each
 *     dose is one row with its scheduled time, and `@@unique([prescriptionItemId,
 *     scheduledAt])` means re-running the schedule cannot duplicate a dose.
 *   • Charting is a state machine: DUE → GIVEN | HELD | REFUSED | MISSED. A dose
 *     that was already given cannot be re-charted, and HELD/REFUSED require a
 *     reason because "why was it not given" is the clinically interesting part.
 *   • Controlled drugs need a witness. The witness must be a different person
 *     from the nurse charting, and the check is on the server.
 *   • Fluid balance is a ledger of entries, not a running total, so a mistaken
 *     entry can be removed and the day's balance recomputed from what is left.
 *   • A handover is written by the outgoing shift and acknowledged by the
 *     incoming one; an unacknowledged handover is visible on the ward.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import {
  handoverAckSchema,
  handoverSchema,
  intakeOutputIdSchema,
  intakeOutputSchema,
  marChartSchema,
  marScheduleSchema,
} from "@/lib/validation/criticalcare"
import { buildMarSchedule, isPrnFrequency, shiftForDate } from "@/lib/criticalcare/rules"

function revalidateNursing(input: {
  admissionId?: string | null
  patientId?: string | null
  wardId?: string | null
}) {
  revalidatePath("/nursing")
  revalidatePath("/nursing/mar")
  revalidatePath("/nursing/io")
  revalidatePath("/nursing/handover")
  if (input.admissionId) revalidatePath(`/ipd/${input.admissionId}`)
  if (input.patientId) revalidatePath(`/patients/${input.patientId}`)
}

export const scheduleMar = protectedAction<unknown, { created: number; skipped: number }>(
  "nursing:record",
  async (context, input) => {
    const parsed = marScheduleSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const admission = await prisma.admission.findUnique({
      where: { id: data.admissionId },
      select: {
        id: true,
        patientId: true,
        organizationId: true,
        facilityId: true,
        status: true,
        encounters: { select: { id: true }, orderBy: { startedAt: "desc" }, take: 1 },
      },
    })
    if (!admission) return actionError("Admission not found.", { code: "NOT_FOUND" })
    if (admission.status !== "ADMITTED") {
      return actionError("This patient is no longer admitted.", { code: "CONFLICT" })
    }

    const prescriptions = await prisma.prescription.findMany({
      where: {
        patientId: admission.patientId,
        status: { not: "CANCELLED" },
        OR: [{ admissionId: admission.id }, { admissionId: null }],
        prescribedAt: { gte: new Date(Date.now() - 7 * 86_400_000) },
      },
      select: {
        id: true,
        items: {
          select: {
            id: true,
            drugName: true,
            strength: true,
            dose: true,
            route: true,
            frequency: true,
          },
        },
      },
    })

    let created = 0
    let skipped = 0
    const encounterId = admission.encounters[0]?.id ?? null
    const from = new Date()

    for (const prescription of prescriptions) {
      for (const item of prescription.items) {
        if (isPrnFrequency(item.frequency)) {
          skipped += 1
          continue
        }
        const schedule = buildMarSchedule(item.frequency, from, data.days)
        for (const entry of schedule) {
          const exists = await prisma.medicationAdministration.findUnique({
            where: {
              prescriptionItemId_scheduledAt: {
                prescriptionItemId: item.id,
                scheduledAt: entry.scheduledAt,
              },
            },
            select: { id: true },
          })
          if (exists) continue

          await prisma.medicationAdministration.create({
            data: {
              organizationId: admission.organizationId,
              facilityId: admission.facilityId,
              patientId: admission.patientId,
              admissionId: admission.id,
              encounterId,
              prescriptionId: prescription.id,
              prescriptionItemId: item.id,
              drugName: `${item.drugName}${item.strength ? ` ${item.strength}` : ""}`.trim(),
              dose: item.dose,
              route: item.route,
              scheduledAt: entry.scheduledAt,
              status: "DUE",
            },
          })
          created += 1
        }
      }
    }

    revalidateNursing({ admissionId: admission.id, patientId: admission.patientId })
    return actionOk(
      { created, skipped },
      created === 0
        ? "No new doses to schedule"
        : `${created} dose(s) added to the MAR${skipped > 0 ? ` · ${skipped} PRN line(s) left on demand` : ""}`
    )
  }
)

export const chartAdministration = protectedAction<
  unknown,
  { id: string; status: string }
>("nursing:record", async (context, input) => {
  const parsed = marChartSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const entry = await prisma.medicationAdministration.findUnique({
    where: { id: data.administrationId },
    select: {
      id: true,
      status: true,
      drugName: true,
      admissionId: true,
      patientId: true,
      prescriptionItem: { select: { isControlled: true } },
    },
  })
  if (!entry) return actionError("Dose not found on the MAR.", { code: "NOT_FOUND" })
  if (entry.status !== "DUE") {
    return actionError(`This dose is already charted as ${entry.status.toLowerCase()}.`, {
      code: "CONFLICT",
    })
  }
  if ((data.status === "HELD" || data.status === "REFUSED") && !data.reason) {
    return actionError("Say why the dose was not given.", { code: "VALIDATION" })
  }

  if (entry.prescriptionItem.isControlled) {
    if (!data.witnessId) {
      return actionError("A controlled drug needs a second nurse to witness it.", {
        code: "VALIDATION",
      })
    }
    if (data.witnessId === context.userId) {
      return actionError("The witness must be someone other than the nurse charting.", {
        code: "VALIDATION",
      })
    }
  }

  await prisma.medicationAdministration.update({
    where: { id: entry.id },
    data: {
      status: data.status,
      administeredAt: data.status === "GIVEN" ? new Date() : null,
      administeredById: context.userId,
      witnessId: data.witnessId || null,
      reason: data.reason || null,
      batchNo: data.batchNo || null,
    },
  })

  revalidateNursing({ admissionId: entry.admissionId, patientId: entry.patientId })
  return actionOk(
    { id: entry.id, status: data.status },
    `${entry.drugName} — ${data.status.toLowerCase()}`
  )
})

export const recordIntakeOutput = protectedAction<unknown, { id: string }>(
  "nursing:record",
  async (context, input) => {
    const parsed = intakeOutputSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const patient = await prisma.patient.findFirst({
      where: { id: data.patientId, organizationId: context.organizationId ?? undefined },
      select: { id: true, organizationId: true, facilityId: true },
    })
    if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })

    const admission = data.admissionId
      ? await prisma.admission.findUnique({
          where: { id: data.admissionId },
          select: { id: true, patientId: true, facilityId: true },
        })
      : null
    if (data.admissionId && (!admission || admission.patientId !== patient.id)) {
      return actionError("That admission belongs to another patient.", { code: "VALIDATION" })
    }

    const facilityId = admission?.facilityId ?? patient.facilityId ?? context.facilityId
    if (!facilityId) {
      return actionError("No facility to record against.", { code: "CONFLICT" })
    }

    const recordedAt = data.recordedAtISO ? new Date(data.recordedAtISO) : new Date()
    if (Number.isNaN(recordedAt.getTime())) {
      return actionError("That time is not a valid date.", { code: "VALIDATION" })
    }

    const entry = await prisma.intakeOutputEntry.create({
      data: {
        organizationId: patient.organizationId,
        facilityId,
        patientId: patient.id,
        admissionId: admission?.id ?? null,
        type: data.type,
        category: data.category,
        volumeMl: data.volumeMl,
        shift: shiftForDate(recordedAt, context.organization?.timezone ?? "Asia/Kolkata"),
        recordedAt,
        recordedById: context.userId,
        notes: data.notes || null,
      },
      select: { id: true },
    })

    revalidateNursing({ admissionId: admission?.id, patientId: patient.id })
    return actionOk(
      { id: entry.id },
      `${data.type === "INTAKE" ? "Intake" : "Output"} recorded — ${data.volumeMl} ml`
    )
  }
)

export const deleteIntakeOutput = protectedAction<unknown, { id: string }>(
  "nursing:record",
  async (context, input) => {
    const parsed = intakeOutputIdSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const entry = await prisma.intakeOutputEntry.findUnique({
      where: { id: parsed.data.entryId },
      select: { id: true, patientId: true, admissionId: true, recordedAt: true },
    })
    if (!entry) return actionError("Entry not found.", { code: "NOT_FOUND" })
    if (Date.now() - entry.recordedAt.getTime() > 24 * 3_600_000) {
      return actionError("Only entries from the last 24 hours can be removed.", { code: "CONFLICT" })
    }

    await prisma.intakeOutputEntry.delete({ where: { id: entry.id } })
    revalidateNursing({ admissionId: entry.admissionId, patientId: entry.patientId })
    return actionOk({ id: entry.id }, "Entry removed")
  }
)

export const createHandover = protectedAction<unknown, { id: string }>(
  "nursing:handover",
  async (context, input) => {
    const parsed = handoverSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const row = await prisma.shiftHandover.create({
      data: {
        organizationId: context.organizationId,
        facilityId: context.facilityId,
        wardId: data.wardId || null,
        shift: data.shift,
        handoverAt: new Date(),
        fromUserId: context.userId,
        toUserId: data.toUserId || null,
        summary: data.summary,
        sickPatients: data.sickPatients || null,
        pendingTasks: data.pendingTasks || null,
        bedStatusNote: data.bedStatusNote || null,
        status: "DRAFT",
      },
      select: { id: true },
    })

    revalidateNursing({ wardId: data.wardId ?? null })
    return actionOk({ id: row.id }, "Handover written — waiting for the next shift to acknowledge")
  }
)

export const acknowledgeHandover = protectedAction<unknown, { id: string }>(
  "nursing:handover",
  async (context, input) => {
    const parsed = handoverAckSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const handover = await prisma.shiftHandover.findUnique({
      where: { id: parsed.data.handoverId },
      select: { id: true, status: true, fromUserId: true, shift: true },
    })
    if (!handover) return actionError("Handover not found.", { code: "NOT_FOUND" })
    if (handover.status === "ACKNOWLEDGED") {
      return actionError("This handover is already acknowledged.", { code: "CONFLICT" })
    }
    if (handover.fromUserId === context.userId) {
      return actionError("The outgoing nurse cannot acknowledge their own handover.", {
        code: "VALIDATION",
      })
    }

    await prisma.shiftHandover.update({
      where: { id: handover.id },
      data: {
        status: "ACKNOWLEDGED",
        acknowledgedAt: new Date(),
        acknowledgedById: context.userId,
        toUserId: handover.status === "DRAFT" ? context.userId : undefined,
      },
    })

    revalidateNursing({})
    return actionOk({ id: handover.id }, "Handover acknowledged")
  }
)

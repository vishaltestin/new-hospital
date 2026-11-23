"use server"

import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import { ConflictError, NotFoundError } from "@/lib/errors"
import {
  clinicalNoteSchema,
  clinicalOrderSchema,
  diagnosisSchema,
  signNoteSchema,
  updateNoteSchema,
  vitalSignsSchema,
  type ClinicalNoteInput,
  type ClinicalOrderInput,
  type DiagnosisInput,
  type VitalSignsInput,
} from "@/lib/validation/clinical"
import { closeEncounterInTx } from "@/lib/clinical/encounter"
import { z } from "zod"
import { withTx } from "@/lib/db/tx"

function revalidateClinical(patientId: string, encounterId?: string) {
  if (encounterId) revalidatePath(`/encounters/${encounterId}`)
  revalidatePath(`/patients/${patientId}`)
  revalidatePath("/ipd")
}

// ─── Notes ───────────────────────────────────────────────────────────────────

export const createClinicalNote = protectedAction<
  ClinicalNoteInput,
  { id: string }
>("emr:create", async (context, input) => {
  const parsed = clinicalNoteSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const note = await prisma.clinicalNote.create({
    data: {
      encounterId: data.encounterId ?? null,
      admissionId: data.admissionId ?? null,
      patientId: data.patientId,
      type: data.type,
      status: "DRAFT",
      title: data.title || null,
      body: data.body,
      authorId: context.userId,
    },
    select: { id: true },
  })

  revalidateClinical(data.patientId, data.encounterId)
  return actionOk(note, "Note saved as a draft. Sign it to lock the record.")
})

export const updateClinicalNote = protectedAction<
  z.infer<typeof updateNoteSchema>,
  { id: string }
>("emr:update", async (context, input) => {
  const parsed = updateNoteSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const note = await prisma.clinicalNote.findUnique({
    where: { id: parsed.data.noteId },
    select: {
      id: true,
      status: true,
      patientId: true,
      encounterId: true,
      authorId: true,
    },
  })

  if (!note) return actionError("Note not found.", { code: "NOT_FOUND" })
  if (note.status === "SIGNED") {
    return actionError(
      "Signed notes are locked. Add an amendment instead of editing.",
      { code: "CONFLICT" }
    )
  }
  if (note.authorId !== context.userId && !context.can("emr:sign")) {
    return actionError("You can only edit your own drafts.", {
      code: "FORBIDDEN",
    })
  }

  const updated = await prisma.clinicalNote.update({
    where: { id: note.id },
    data: { title: parsed.data.title || null, body: parsed.data.body },
    select: { id: true },
  })

  revalidateClinical(note.patientId, note.encounterId ?? undefined)
  return actionOk(updated, "Draft updated.")
})

/**
 * Signing locks the note. A signed note is the legal record, so later corrections
 * are new amendment rows that point back at it — never an in-place edit.
 */
export const signClinicalNote = protectedAction<
  z.infer<typeof signNoteSchema>,
  { id: string }
>("emr:sign", async (context, input) => {
  const parsed = signNoteSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const note = await prisma.clinicalNote.findUnique({
    where: { id: parsed.data.noteId },
    select: {
      id: true,
      status: true,
      patientId: true,
      encounterId: true,
      authorId: true,
    },
  })

  if (!note) return actionError("Note not found.", { code: "NOT_FOUND" })
  if (note.status === "SIGNED") {
    return actionError("This note is already signed.", { code: "CONFLICT" })
  }
  if (note.authorId !== context.userId && !context.can("emr:sign")) {
    return actionError("Only the author or a signing clinician can sign.", {
      code: "FORBIDDEN",
    })
  }

  const signed = await prisma.clinicalNote.update({
    where: { id: note.id },
    data: {
      status: "SIGNED",
      signedAt: new Date(),
      signedById: context.userId,
    },
    select: { id: true },
  })

  revalidateClinical(note.patientId, note.encounterId ?? undefined)
  return actionOk(signed, "Note signed and locked.")
})

export const deleteDraftNote = protectedAction<{ noteId: string }, null>(
  "emr:update",
  async (context, input) => {
    const note = await prisma.clinicalNote.findUnique({
      where: { id: input.noteId },
      select: {
        id: true,
        status: true,
        authorId: true,
        patientId: true,
        encounterId: true,
      },
    })
    if (!note) return actionError("Note not found.", { code: "NOT_FOUND" })
    if (note.status === "SIGNED") {
      return actionError("Signed notes cannot be deleted.", {
        code: "CONFLICT",
      })
    }
    if (note.authorId !== context.userId && !context.can("emr:sign")) {
      return actionError("You can only delete your own drafts.", {
        code: "FORBIDDEN",
      })
    }

    await prisma.clinicalNote.delete({ where: { id: note.id } })
    revalidateClinical(note.patientId, note.encounterId ?? undefined)
    return actionOk(null, "Draft discarded.")
  }
)

// ─── Diagnoses ───────────────────────────────────────────────────────────────

export const addDiagnosis = protectedAction<DiagnosisInput, { id: string }>(
  "emr:create",
  async (context, input) => {
    const parsed = diagnosisSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const diagnosis = await prisma.diagnosis.create({
      data: {
        encounterId: data.encounterId ?? null,
        admissionId: data.admissionId ?? null,
        patientId: data.patientId,
        code: data.code || null,
        description: data.description,
        type: data.type,
        certainty: data.certainty,
        notes: data.notes || null,
        diagnosedById: context.userId,
      },
      select: { id: true },
    })

    revalidateClinical(data.patientId, data.encounterId)
    return actionOk(diagnosis, "Diagnosis recorded.")
  }
)

export const resolveDiagnosis = protectedAction<{ diagnosisId: string }, null>(
  "emr:update",
  async (_context, input) => {
    const diagnosis = await prisma.diagnosis.findUnique({
      where: { id: input.diagnosisId },
      select: {
        id: true,
        patientId: true,
        encounterId: true,
        resolvedAt: true,
      },
    })
    if (!diagnosis)
      return actionError("Diagnosis not found.", { code: "NOT_FOUND" })
    if (diagnosis.resolvedAt) {
      return actionError("That diagnosis is already resolved.", {
        code: "CONFLICT",
      })
    }

    await prisma.diagnosis.update({
      where: { id: diagnosis.id },
      data: { resolvedAt: new Date() },
    })
    revalidateClinical(diagnosis.patientId, diagnosis.encounterId ?? undefined)
    return actionOk(null, "Diagnosis marked resolved.")
  }
)

// ─── Vitals ──────────────────────────────────────────────────────────────────

export const recordVitals = protectedAction<VitalSignsInput, { id: string }>(
  ["emr:create", "nursing:record"],
  async (context, input) => {
    const parsed = vitalSignsSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const hasAnyReading = [
      data.temperatureC,
      data.pulse,
      data.respRate,
      data.systolic,
      data.spo2,
      data.weightKg,
      data.randomGlucose,
    ].some((value) => value !== undefined)

    if (!hasAnyReading) {
      return actionError("Enter at least one observation.", {
        code: "VALIDATION",
      })
    }
    if (
      data.systolic !== undefined &&
      data.diastolic !== undefined &&
      data.diastolic >= data.systolic
    ) {
      return actionError("Diastolic pressure must be lower than systolic.", {
        code: "VALIDATION",
        fieldErrors: { diastolic: ["Must be lower than systolic"] },
      })
    }

    const vitals = await prisma.vitalSigns.create({
      data: {
        patientId: data.patientId,
        encounterId: data.encounterId ?? null,
        admissionId: data.admissionId ?? null,
        recordedById: context.userId,
        temperatureC: data.temperatureC ?? null,
        pulse: data.pulse ?? null,
        respRate: data.respRate ?? null,
        systolic: data.systolic ?? null,
        diastolic: data.diastolic ?? null,
        spo2: data.spo2 ?? null,
        weightKg: data.weightKg ?? null,
        heightCm: data.heightCm ?? null,
        painScore: data.painScore ?? null,
        randomGlucose: data.randomGlucose ?? null,
        notes: data.notes || null,
      },
      select: { id: true },
    })

    revalidateClinical(data.patientId, data.encounterId)
    return actionOk(vitals, "Observations recorded.")
  }
)

// ─── Orders ──────────────────────────────────────────────────────────────────

export const createClinicalOrder = protectedAction<
  ClinicalOrderInput,
  { id: string; orderNo: string }
>("emr:create", async (context, input) => {
  const parsed = clinicalOrderSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  if (!context.organizationId) {
    return actionError("Your account is not attached to an organisation.", {
      code: "FORBIDDEN",
    })
  }

  const patient = await prisma.patient.findUnique({
    where: { id: data.patientId },
    select: { facilityId: true },
  })
  if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })

  try {
    const order = await withTx(async (tx) => {
      const sequence = await consumeSequence(tx, "clinical.order")
      return tx.clinicalOrder.create({
        data: {
          orderNo: sequence.formatted,
          organizationId: context.organizationId!,
          facilityId: patient.facilityId ?? context.facilityId ?? "",
          patientId: data.patientId,
          encounterId: data.encounterId ?? null,
          admissionId: data.admissionId ?? null,
          type: data.type,
          priority: data.priority,
          status: "ORDERED",
          summary: data.summary,
          details: data.details || null,
          orderedById: context.userId,
        },
        select: { id: true, orderNo: true },
      })
    })

    revalidateClinical(data.patientId, data.encounterId)
    return actionOk(order, `Order ${order.orderNo} placed.`)
  } catch (error) {
    if (error instanceof NotFoundError) {
      return actionError(
        "The order number sequence is not configured. Run the seed.",
        { code: "CONFLICT" }
      )
    }
    throw error
  }
})

const orderStatusSchema = z.object({
  orderId: z.string().min(1),
  status: z.enum(["IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  reason: z.string().trim().max(200).optional(),
})

export const updateOrderStatus = protectedAction<
  z.infer<typeof orderStatusSchema>,
  null
>("emr:update", async (_context, input) => {
  const parsed = orderStatusSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const order = await prisma.clinicalOrder.findUnique({
    where: { id: parsed.data.orderId },
    select: {
      id: true,
      orderNo: true,
      status: true,
      patientId: true,
      encounterId: true,
    },
  })
  if (!order) return actionError("Order not found.", { code: "NOT_FOUND" })

  const allowed: Record<string, string[]> = {
    ORDERED: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
    IN_PROGRESS: ["COMPLETED", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
  }

  if (!allowed[order.status]?.includes(parsed.data.status)) {
    return actionError(
      `An order that is ${order.status.toLowerCase()} cannot move to ${parsed.data.status.toLowerCase()}.`,
      { code: "CONFLICT" }
    )
  }

  const now = new Date()
  await prisma.clinicalOrder.update({
    where: { id: order.id },
    data: {
      status: parsed.data.status,
      startedAt: parsed.data.status === "IN_PROGRESS" ? now : undefined,
      completedAt: parsed.data.status === "COMPLETED" ? now : undefined,
      cancelledAt: parsed.data.status === "CANCELLED" ? now : undefined,
      cancelReason:
        parsed.data.status === "CANCELLED"
          ? parsed.data.reason || "Cancelled"
          : undefined,
    },
  })

  revalidateClinical(order.patientId, order.encounterId ?? undefined)
  return actionOk(null, `Order ${order.orderNo} updated.`)
})

// ─── Encounter lifecycle ─────────────────────────────────────────────────────

export const closeEncounter = protectedAction<{ encounterId: string }, null>(
  "emr:update",
  async (_context, input) => {
    const encounter = await prisma.encounter.findUnique({
      where: { id: input.encounterId },
      select: {
        id: true,
        patientId: true,
        doctorProfileId: true,
        status: true,
      },
    })
    if (!encounter)
      return actionError("Encounter not found.", { code: "NOT_FOUND" })
    if (encounter.status === "CLOSED") {
      return actionError("This encounter is already closed.", {
        code: "CONFLICT",
      })
    }

    const unsigned = await prisma.clinicalNote.count({
      where: { encounterId: encounter.id, status: "DRAFT" },
    })
    if (unsigned > 0) {
      throw new ConflictError(
        `${unsigned} note${unsigned === 1 ? " is" : "s are"} still unsigned — sign or discard before closing.`
      )
    }

    await withTx((tx) =>
      closeEncounterInTx(tx, { encounterId: encounter.id })
    )
    revalidateClinical(encounter.patientId, encounter.id)
    return actionOk(null, "Encounter closed.")
  }
)

"use server"

/**
 * Operation theatre actions — scheduling, the pre-op checklist, the intra-op note
 * and recovery.
 *
 * The rules that matter:
 *
 *   • A theatre cannot run two cases at once. `scheduleSurgery` and
 *     `rescheduleSurgery` run `theatreConflicts` against every live case and
 *     refuse an overlap unless the surgeon explicitly overrides it.
 *   • The checklist gates the knife. A case cannot start until consent is signed
 *     and the pre-anaesthetic check is done — an emergency case may start with
 *     both recorded in the same breath, but never with them missing.
 *   • The intra-op note is mandatory to finish. Completion requires what was
 *     actually done, the counts reconciled, and the end time; only then does the
 *     theatre go to CLEANING and the procedure charge get raised.
 *   • Cancelling keeps the row. A cancelled case stays in the record with its
 *     reason, because "why was this cancelled" is a clinical question.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import {
  cancelSurgerySchema,
  intraOpSchema,
  postOpSchema,
  preOpSchema,
  rescheduleSurgerySchema,
  surgeryIdSchema,
  surgerySchema,
  theatreSchema,
} from "@/lib/validation/criticalcare"
import { theatreConflicts, type TheatreWindow } from "@/lib/criticalcare/rules"
import { createCharge } from "@/lib/billing/charges"

function revalidateOt(input: { caseId?: string; patientId?: string; admissionId?: string }) {
  revalidatePath("/ot")
  revalidatePath("/ot/new")
  if (input.caseId) revalidatePath(`/ot/${input.caseId}`)
  if (input.patientId) revalidatePath(`/patients/${input.patientId}`)
  if (input.admissionId) revalidatePath(`/ipd/${input.admissionId}`)
}

async function liveWindows(theatreId: string, excludeCaseId?: string): Promise<TheatreWindow[]> {
  const rows = await prisma.surgicalCase.findMany({
    where: {
      theatreId,
      status: { notIn: ["CANCELLED", "COMPLETED"] },
      ...(excludeCaseId ? { id: { not: excludeCaseId } } : {}),
    },
    select: {
      id: true,
      theatreId: true,
      plannedStart: true,
      plannedEnd: true,
      status: true,
    },
  })
  return rows.map((row) => ({
    id: row.id,
    theatreId: row.theatreId ?? theatreId,
    plannedStart: row.plannedStart,
    plannedEnd: row.plannedEnd,
    status: row.status,
  }))
}

export const upsertTheatre = protectedAction<unknown, { id: string }>(
  "ot:schedule",
  async (context, input) => {
    const parsed = theatreSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const existing = data.id
      ? await prisma.operationTheatre.findUnique({
          where: { id: data.id },
          select: { id: true, facilityId: true },
        })
      : null

    const row = existing
      ? await prisma.operationTheatre.update({
          where: { id: existing.id },
          data: {
            name: data.name,
            type: data.type,
            status: data.status,
            floor: data.floor || null,
            isActive: data.isActive,
          },
          select: { id: true },
        })
      : await prisma.operationTheatre.create({
          data: {
            facilityId: context.facilityId,
            code: data.code,
            name: data.name,
            type: data.type,
            status: data.status,
            floor: data.floor || null,
            isActive: data.isActive,
          },
          select: { id: true },
        })

    revalidateOt({})
    revalidatePath("/ot/theatres")
    return actionOk({ id: row.id }, existing ? "Theatre updated" : "Theatre added")
  }
)

export const scheduleSurgery = protectedAction<
  unknown,
  { id: string; caseNo: string; theatreId: string | null }
>("ot:schedule", async (context, input) => {
  const parsed = surgerySchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  if (!context.organizationId) {
    return actionError("Your account is not attached to an organisation.", { code: "FORBIDDEN" })
  }

  const patient = await prisma.patient.findFirst({
    where: { id: data.patientId, organizationId: context.organizationId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      organizationId: true,
      facilityId: true,
    },
  })
  if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })

  const facilityId = patient.facilityId ?? context.facilityId
  if (!facilityId) {
    return actionError("Neither the patient nor your account is attached to a facility.", {
      code: "CONFLICT",
    })
  }

  const plannedStart = new Date(data.plannedStartISO)
  if (Number.isNaN(plannedStart.getTime())) {
    return actionError("That start time is not a valid date.", { code: "VALIDATION" })
  }
  const plannedEnd = new Date(plannedStart.getTime() + data.estimatedMinutes * 60_000)

  if (data.theatreId) {
    const theatre = await prisma.operationTheatre.findUnique({
      where: { id: data.theatreId },
      select: { id: true, status: true, isActive: true, name: true },
    })
    if (!theatre) return actionError("Theatre not found.", { code: "NOT_FOUND" })
    if (!theatre.isActive || theatre.status === "OUT_OF_SERVICE") {
      return actionError(`${theatre.name} is out of service.`, { code: "CONFLICT" })
    }

    const conflicts = theatreConflicts(await liveWindows(theatre.id), {
      theatreId: theatre.id,
      plannedStart,
      plannedEnd,
      status: "SCHEDULED",
    })
    if (conflicts.length > 0 && !data.allowConflict) {
      return actionError(
        `${theatre.name} already has a case in that window. Pick another theatre or override deliberately.`,
        { code: "CONFLICT" }
      )
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const sequence = await consumeSequence(tx, "ot.case")
    return tx.surgicalCase.create({
      data: {
        caseNo: sequence.formatted,
        organizationId: patient.organizationId,
        facilityId,
        patientId: patient.id,
        encounterId: data.encounterId || null,
        admissionId: data.admissionId || null,
        theatreId: data.theatreId || null,
        procedureName: data.procedureName,
        procedureCode: data.procedureCode || null,
        site: data.site || null,
        urgency: data.urgency,
        status: data.theatreId ? "SCHEDULED" : "REQUESTED",
        plannedStart,
        plannedEnd,
        estimatedMinutes: data.estimatedMinutes,
        surgeonId: data.surgeonId || null,
        anaesthetistId: data.anaesthetistId || null,
        scrubNurseId: data.scrubNurseId || null,
        circulatingNurseId: data.circulatingNurseId || null,
        anaesthesiaType: data.anaesthesiaType ?? null,
        asaGrade: data.asaGrade ?? null,
        bloodReservedUnits: data.bloodReservedUnits,
        notes: data.notes || null,
        createdById: context.userId,
      },
      select: { id: true, caseNo: true, theatreId: true },
    })
  })

  revalidateOt({ caseId: result.id, patientId: patient.id, admissionId: data.admissionId ?? undefined })
  return actionOk(
    { id: result.id, caseNo: result.caseNo, theatreId: result.theatreId },
    `${result.caseNo} scheduled — ${data.procedureName}`
  )
})

export const rescheduleSurgery = protectedAction<unknown, { id: string }>(
  "ot:schedule",
  async (context, input) => {
    const parsed = rescheduleSurgerySchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const surgery = await prisma.surgicalCase.findUnique({
      where: { id: data.caseId },
      select: {
        id: true,
        caseNo: true,
        patientId: true,
        admissionId: true,
        status: true,
        theatreId: true,
        estimatedMinutes: true,
      },
    })
    if (!surgery) return actionError("Surgical case not found.", { code: "NOT_FOUND" })
    if (surgery.status === "COMPLETED" || surgery.status === "IN_PROGRESS") {
      return actionError("This case is already under way.", { code: "CONFLICT" })
    }
    if (surgery.status === "CANCELLED") {
      return actionError("This case was cancelled.", { code: "CONFLICT" })
    }

    const plannedStart = new Date(data.plannedStartISO)
    if (Number.isNaN(plannedStart.getTime())) {
      return actionError("That start time is not a valid date.", { code: "VALIDATION" })
    }
    const minutes = data.estimatedMinutes ?? surgery.estimatedMinutes ?? 60
    const plannedEnd = new Date(plannedStart.getTime() + minutes * 60_000)
    const theatreId = data.theatreId ?? surgery.theatreId

    if (theatreId) {
      const conflicts = theatreConflicts(await liveWindows(theatreId, surgery.id), {
        id: surgery.id,
        theatreId,
        plannedStart,
        plannedEnd,
        status: "SCHEDULED",
      })
      if (conflicts.length > 0 && !data.allowConflict) {
        return actionError("That theatre is already booked in that window.", { code: "CONFLICT" })
      }
    }

    await prisma.surgicalCase.update({
      where: { id: surgery.id },
      data: {
        plannedStart,
        plannedEnd,
        estimatedMinutes: minutes,
        theatreId,
        status: theatreId ? "SCHEDULED" : "REQUESTED",
      },
    })

    revalidateOt({ caseId: surgery.id, patientId: surgery.patientId })
    return actionOk({ id: surgery.id }, `${surgery.caseNo} rescheduled`)
  }
)

export const savePreOpChecklist = protectedAction<unknown, { id: string; ready: boolean }>(
  "ot:manage",
  async (context, input) => {
    const parsed = preOpSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const surgery = await prisma.surgicalCase.findUnique({
      where: { id: data.caseId },
      select: { id: true, caseNo: true, patientId: true, status: true },
    })
    if (!surgery) return actionError("Surgical case not found.", { code: "NOT_FOUND" })
    if (surgery.status === "COMPLETED" || surgery.status === "CANCELLED") {
      return actionError("This case is closed.", { code: "CONFLICT" })
    }

    await prisma.preOpChecklist.upsert({
      where: { caseId: surgery.id },
      create: {
        caseId: surgery.id,
        consentSigned: data.consentSigned,
        consentBy: data.consentBy || null,
        npoSince: data.npoSinceISO ? new Date(data.npoSinceISO) : null,
        allergiesChecked: data.allergiesChecked,
        siteMarked: data.siteMarked,
        bloodArranged: data.bloodArranged,
        investigationsReviewed: data.investigationsReviewed,
        pacDone: data.pacDone,
        asaGrade: data.asaGrade ?? null,
        airwayAssessment: data.airwayAssessment || null,
        checkedById: context.userId,
        checkedAt: new Date(),
        notes: data.notes || null,
      },
      update: {
        consentSigned: data.consentSigned,
        consentBy: data.consentBy || null,
        npoSince: data.npoSinceISO ? new Date(data.npoSinceISO) : null,
        allergiesChecked: data.allergiesChecked,
        siteMarked: data.siteMarked,
        bloodArranged: data.bloodArranged,
        investigationsReviewed: data.investigationsReviewed,
        pacDone: data.pacDone,
        asaGrade: data.asaGrade ?? null,
        airwayAssessment: data.airwayAssessment || null,
        checkedById: context.userId,
        notes: data.notes || null,
      },
    })

    // The ASA grade on the checklist is the one the anaesthetist signed off.
    if (data.asaGrade) {
      await prisma.surgicalCase.update({
        where: { id: surgery.id },
        data: { asaGrade: data.asaGrade },
      })
    }

    const ready = data.consentSigned && data.pacDone
    revalidateOt({ caseId: surgery.id, patientId: surgery.patientId })
    return actionOk(
      { id: surgery.id, ready },
      ready ? "Checklist complete — the case may proceed" : "Checklist saved — consent and PAC still needed"
    )
  }
)

export const startSurgery = protectedAction<unknown, { id: string }>(
  "ot:manage",
  async (context, input) => {
    const parsed = surgeryIdSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const { caseId } = parsed.data

    const surgery = await prisma.surgicalCase.findUnique({
      where: { id: caseId },
      select: {
        id: true,
        caseNo: true,
        patientId: true,
        admissionId: true,
        status: true,
        theatreId: true,
        urgency: true,
        preOp: { select: { consentSigned: true, pacDone: true } },
      },
    })
    if (!surgery) return actionError("Surgical case not found.", { code: "NOT_FOUND" })
    if (surgery.status === "IN_PROGRESS") {
      return actionError("This case is already running.", { code: "CONFLICT" })
    }
    if (surgery.status === "COMPLETED" || surgery.status === "CANCELLED") {
      return actionError("This case is closed.", { code: "CONFLICT" })
    }
    if (!surgery.preOp?.consentSigned || !surgery.preOp?.pacDone) {
      return actionError(
        "Consent and the pre-anaesthetic check must be recorded before the case starts.",
        { code: "CONFLICT" }
      )
    }

    const now = new Date()
    await prisma.$transaction(async (tx) => {
      await tx.surgicalCase.update({
        where: { id: surgery.id },
        data: { status: "IN_PROGRESS", actualStart: now },
      })
      if (surgery.theatreId) {
        await tx.operationTheatre.update({
          where: { id: surgery.theatreId },
          data: { status: "IN_USE" },
        })
      }
    })

    revalidateOt({ caseId: surgery.id, patientId: surgery.patientId })
    return actionOk({ id: surgery.id }, `${surgery.caseNo} started`)
  }
)

export const saveIntraOpRecord = protectedAction<unknown, { id: string }>(
  "ot:manage",
  async (context, input) => {
    const parsed = intraOpSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const surgery = await prisma.surgicalCase.findUnique({
      where: { id: data.caseId },
      select: { id: true, caseNo: true, patientId: true, status: true },
    })
    if (!surgery) return actionError("Surgical case not found.", { code: "NOT_FOUND" })
    if (surgery.status === "CANCELLED") {
      return actionError("This case was cancelled.", { code: "CONFLICT" })
    }

    const payload = {
      anaesthesiaStart: data.anaesthesiaStartISO ? new Date(data.anaesthesiaStartISO) : null,
      surgeryStart: data.surgeryStartISO ? new Date(data.surgeryStartISO) : null,
      surgeryEnd: data.surgeryEndISO ? new Date(data.surgeryEndISO) : null,
      anaesthesiaEnd: data.anaesthesiaEndISO ? new Date(data.anaesthesiaEndISO) : null,
      procedurePerformed: data.procedurePerformed,
      findings: data.findings || null,
      complications: data.complications || null,
      bloodLossMl: data.bloodLossMl ?? null,
      urineOutputMl: data.urineOutputMl ?? null,
      specimens: data.specimens || null,
      countsCorrect: data.countsCorrect,
      drains: data.drains || null,
      implants: data.implants || null,
      notes: data.notes || null,
      recordedById: context.userId,
    }

    await prisma.intraOpRecord.upsert({
      where: { caseId: surgery.id },
      create: { caseId: surgery.id, ...payload },
      update: payload,
    })

    revalidateOt({ caseId: surgery.id, patientId: surgery.patientId })
    return actionOk({ id: surgery.id }, "Operative note saved")
  }
)

export const completeSurgery = protectedAction<
  unknown,
  { id: string; charged: number }
>("ot:manage", async (context, input) => {
  const parsed = surgeryIdSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const { caseId } = parsed.data

  const surgery = await prisma.surgicalCase.findUnique({
    where: { id: caseId },
    select: {
      id: true,
      caseNo: true,
      patientId: true,
      admissionId: true,
      encounterId: true,
      organizationId: true,
      facilityId: true,
      status: true,
      theatreId: true,
      procedureName: true,
      procedureCode: true,
      intraOp: { select: { id: true, countsCorrect: true, surgeryEnd: true } },
    },
  })
  if (!surgery) return actionError("Surgical case not found.", { code: "NOT_FOUND" })
  if (surgery.status === "COMPLETED") {
    return actionError("This case is already completed.", { code: "CONFLICT" })
  }
  if (surgery.status !== "IN_PROGRESS") {
    return actionError("Start the case before completing it.", { code: "CONFLICT" })
  }
  if (!surgery.intraOp) {
    return actionError("Write the operative note before completing the case.", { code: "CONFLICT" })
  }
  if (!surgery.intraOp.countsCorrect) {
    return actionError(
      "Instrument and swab counts must be reconciled before the case can be closed.",
      { code: "CONFLICT" }
    )
  }

  const now = new Date()
  const charged = await prisma.$transaction(async (tx) => {
    await tx.surgicalCase.update({
      where: { id: surgery.id },
      data: { status: "COMPLETED", actualEnd: now },
    })
    if (surgery.theatreId) {
      await tx.operationTheatre.update({
        where: { id: surgery.theatreId },
        data: { status: "CLEANING" },
      })
    }

    // The procedure is billed from the tariff master, priced by the procedure
    // code on the case. No tariff, no charge — the price is never invented here.
    const tariff = surgery.procedureCode
      ? await tx.serviceTariff.findFirst({
          where: {
            organizationId: surgery.organizationId,
            code: surgery.procedureCode,
            isActive: true,
          },
          select: { id: true, price: true, gstRate: true, name: true },
        })
      : null

    if (!tariff) return 0

    const charge = await createCharge(tx, {
      organizationId: surgery.organizationId,
      facilityId: surgery.facilityId,
      patientId: surgery.patientId,
      encounterId: surgery.encounterId,
      admissionId: surgery.admissionId,
      sourceType: "PROCEDURE",
      sourceId: `ot:${surgery.id}`,
      tariffId: tariff.id,
      description: `${tariff.name} — ${surgery.caseNo}`,
      quantity: 1,
      unitPrice: Number(tariff.price),
      taxRate: Number(tariff.gstRate),
      serviceDate: now,
      createdById: context.userId,
    })
    return charge ? Number(tariff.price) : 0
  })

  revalidateOt({ caseId: surgery.id, patientId: surgery.patientId })
  return actionOk(
    { id: surgery.id, charged },
    charged > 0 ? `${surgery.caseNo} completed — procedure charged` : `${surgery.caseNo} completed`
  )
})

export const savePostOpRecord = protectedAction<unknown, { id: string }>(
  "ot:manage",
  async (context, input) => {
    const parsed = postOpSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const surgery = await prisma.surgicalCase.findUnique({
      where: { id: data.caseId },
      select: { id: true, caseNo: true, patientId: true, status: true },
    })
    if (!surgery) return actionError("Surgical case not found.", { code: "NOT_FOUND" })

    const payload = {
      destination: data.destination,
      aldreteScore: data.aldreteScore ?? null,
      painScore: data.painScore ?? null,
      recoveryMinutes: data.recoveryMinutes ?? null,
      handoverToId: data.handoverToId || null,
      notes: data.notes || null,
      recordedById: context.userId,
    }

    await prisma.postOpRecord.upsert({
      where: { caseId: surgery.id },
      create: { caseId: surgery.id, ...payload },
      update: payload,
    })

    revalidateOt({ caseId: surgery.id, patientId: surgery.patientId })
    return actionOk({ id: surgery.id }, "Recovery note saved")
  }
)

export const cancelSurgery = protectedAction<unknown, { id: string }>(
  "ot:schedule",
  async (context, input) => {
    const parsed = cancelSurgerySchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const surgery = await prisma.surgicalCase.findUnique({
      where: { id: data.caseId },
      select: { id: true, caseNo: true, patientId: true, status: true, theatreId: true },
    })
    if (!surgery) return actionError("Surgical case not found.", { code: "NOT_FOUND" })
    if (surgery.status === "COMPLETED") {
      return actionError("A completed case cannot be cancelled.", { code: "CONFLICT" })
    }
    if (surgery.status === "CANCELLED") {
      return actionError("This case is already cancelled.", { code: "CONFLICT" })
    }

    await prisma.$transaction(async (tx) => {
      await tx.surgicalCase.update({
        where: { id: surgery.id },
        data: { status: "CANCELLED", cancellationReason: data.reason },
      })
      if (surgery.status === "IN_PROGRESS" && surgery.theatreId) {
        await tx.operationTheatre.update({
          where: { id: surgery.theatreId },
          data: { status: "CLEANING" },
        })
      }
    })

    revalidateOt({ caseId: surgery.id, patientId: surgery.patientId })
    return actionOk({ id: surgery.id }, `${surgery.caseNo} cancelled`)
  }
)

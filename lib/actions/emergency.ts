"use server"

/**
 * Emergency department actions — registration, triage, treatment and disposition.
 *
 * The rules that matter:
 *
 *   • Registration opens the chart. An attendance is never just a queue entry: it
 *     creates the encounter the clinicians will chart on, so triage vitals and
 *     treatment notes end up on the same record as the admission that follows.
 *   • Triage is a recorded decision, not a label. Level, note, who decided and
 *     when are all stored — and the vitals taken at the door are written as a
 *     `VitalSigns` row so the early-warning score is computed from the same data
 *     the ward sees.
 *   • One live attendance per patient. A second registration while an ER visit is
 *     still open is refused rather than silently forking the record.
 *   • A disposition closes the visit and frees the bay. Admission, discharge,
 *     transfer, death and "left against advice" are all dispositions; leaving
 *     without being seen is a separate, explicitly recorded state.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import {
  erDispositionSchema,
  erLeaveSchema,
  erStatusSchema,
  registrationSchema,
  triageSchema,
} from "@/lib/validation/criticalcare"
import { earlyWarningScore, esiScore, needsEscalation } from "@/lib/criticalcare/rules"
import { markBedForCleaning } from "@/lib/ipd/beds"
import { createCharge } from "@/lib/billing/charges"

function revalidateEr(visitId?: string, patientId?: string) {
  revalidatePath("/emergency")
  revalidatePath("/ipd")
  if (visitId) revalidatePath(`/emergency/${visitId}`)
  if (patientId) revalidatePath(`/patients/${patientId}`)
}

async function facilityFor(patientFacilityId: string | null, contextFacilityId: string | null) {
  return patientFacilityId ?? contextFacilityId ?? null
}

export const registerErVisit = protectedAction<
  unknown,
  { id: string; erNo: string; encounterId: string | null }
>("emergency:register", async (context, input) => {
  const parsed = registrationSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  if (!context.organizationId) {
    return actionError("Your account is not attached to an organisation.", { code: "FORBIDDEN" })
  }

  const patient = await prisma.patient.findFirst({
    where: { id: data.patientId, organizationId: context.organizationId },
    select: {
      id: true,
      mrn: true,
      firstName: true,
      lastName: true,
      facilityId: true,
      organizationId: true,
    },
  })
  if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })

  const facilityId = await facilityFor(patient.facilityId, context.facilityId)
  if (!facilityId) {
    return actionError("Neither the patient nor your account is attached to a facility.", {
      code: "CONFLICT",
    })
  }

  const live = await prisma.emergencyVisit.findFirst({
    where: {
      patientId: patient.id,
      status: { in: ["WAITING", "TRIAGED", "IN_TREATMENT", "OBSERVATION"] },
    },
    select: { id: true, erNo: true },
  })
  if (live) {
    return actionError(
      `${patient.firstName} ${patient.lastName} already has an open ER attendance (${live.erNo}).`,
      { code: "CONFLICT" }
    )
  }

  if (data.bayId) {
    const bay = await prisma.bed.findUnique({
      where: { id: data.bayId },
      select: { id: true, status: true, ward: { select: { type: true, name: true } } },
    })
    if (!bay) return actionError("That bay does not exist.", { code: "NOT_FOUND" })
    if (bay.ward.type !== "EMERGENCY") {
      return actionError("Only emergency bays can hold an ER attendance.", { code: "VALIDATION" })
    }
    if (bay.status !== "AVAILABLE") {
      return actionError(`Bay is ${bay.status.toLowerCase()} in ${bay.ward.name}.`, {
        code: "CONFLICT",
      })
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const erSequence = await consumeSequence(tx, "emergency.visit")
    const encounterSequence = await consumeSequence(tx, "emr.encounter")

    const encounter = await tx.encounter.create({
      data: {
        encounterNo: encounterSequence.formatted,
        organizationId: patient.organizationId,
        facilityId,
        patientId: patient.id,
        type: "EMERGENCY",
        status: "IN_PROGRESS",
        chiefComplaint: data.chiefComplaint,
        startedAt: new Date(),
        createdById: context.userId,
      },
      select: { id: true },
    })

    const visit = await tx.emergencyVisit.create({
      data: {
        erNo: erSequence.formatted,
        organizationId: patient.organizationId,
        facilityId,
        patientId: patient.id,
        encounterId: encounter.id,
        bayId: data.bayId || null,
        arrivalMode: data.arrivalMode,
        arrivalNote: data.arrivalNote || null,
        chiefComplaint: data.chiefComplaint,
        isMlc: data.isMlc,
        mlcNumber: data.mlcNumber || null,
        policeStation: data.policeStation || null,
        status: "WAITING",
        triageLevel: data.triageLevel ?? null,
        esiScore: data.triageLevel ? esiScore(data.triageLevel) : null,
        triagedAt: data.triageLevel ? new Date() : null,
        triagedById: data.triageLevel ? context.userId : null,
        createdById: context.userId,
      },
      select: { id: true, erNo: true },
    })

    if (data.bayId) {
      await tx.bed.update({ where: { id: data.bayId }, data: { status: "OCCUPIED" } })
    }

    // The ER registration fee, priced from the tariff master when one is defined.
    const tariff = await tx.serviceTariff.findFirst({
      where: {
        organizationId: patient.organizationId,
        code: "ER-CONSULT",
        isActive: true,
      },
      select: { id: true, price: true, gstRate: true, name: true },
    })
    if (tariff) {
      await createCharge(tx, {
        organizationId: patient.organizationId,
        facilityId,
        patientId: patient.id,
        encounterId: encounter.id,
        sourceType: "CONSULTATION",
        sourceId: `er:${visit.id}`,
        tariffId: tariff.id,
        description: tariff.name,
        quantity: 1,
        unitPrice: Number(tariff.price),
        taxRate: Number(tariff.gstRate),
        createdById: context.userId,
      })
    }

    return { visit, encounterId: encounter.id }
  })

  revalidateEr(result.visit.id, patient.id)
  return actionOk(
    { id: result.visit.id, erNo: result.visit.erNo, encounterId: result.encounterId },
    `${result.visit.erNo} registered — ${patient.firstName} ${patient.lastName}`
  )
})

export const triageErVisit = protectedAction<
  unknown,
  { id: string; level: string; earlyWarningScore: number | null }
>("emergency:triage", async (context, input) => {
  const parsed = triageSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const visit = await prisma.emergencyVisit.findUnique({
    where: { id: data.visitId },
    select: {
      id: true,
      erNo: true,
      patientId: true,
      encounterId: true,
      organizationId: true,
      facilityId: true,
      status: true,
      triagedAt: true,
    },
  })
  if (!visit) return actionError("ER visit not found.", { code: "NOT_FOUND" })
  if (visit.status === "DISPOSED" || visit.status === "LEFT_WITHOUT_BEING_SEEN") {
    return actionError("This attendance is already closed.", { code: "CONFLICT" })
  }

  const vitalValues = {
    respRate: data.respRate ?? null,
    spo2: data.spo2 ?? null,
    systolic: data.systolic ?? null,
    diastolic: data.diastolic ?? null,
    pulse: data.pulse ?? null,
    temperatureC: data.temperatureC ?? null,
  }
  const hasVitals = Object.values(vitalValues).some((value) => value !== null)
  const warning = hasVitals ? earlyWarningScore({ ...vitalValues, confused: false }) : null

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.emergencyVisit.update({
      where: { id: visit.id },
      data: {
        triageLevel: data.level,
        esiScore: esiScore(data.level),
        triagedAt: new Date(),
        triagedById: context.userId,
        triageNote: data.note || null,
        bayId: data.bayId ?? undefined,
        status: visit.status === "WAITING" ? "TRIAGED" : visit.status,
      },
      select: { id: true, erNo: true, status: true },
    })

    if (hasVitals && visit.encounterId) {
      await tx.vitalSigns.create({
        data: {
          patientId: visit.patientId,
          encounterId: visit.encounterId,
          recordedById: context.userId,
          temperatureC: vitalValues.temperatureC,
          pulse: vitalValues.pulse,
          respRate: vitalValues.respRate,
          systolic: vitalValues.systolic,
          diastolic: vitalValues.diastolic,
          spo2: vitalValues.spo2,
          recordedAt: new Date(),
          notes: "Recorded at ER triage",
        },
      })
    }

    if (data.bayId) {
      const bay = await tx.bed.findUnique({
        where: { id: data.bayId },
        select: { id: true, status: true },
      })
      if (!bay) throw new Error("Bay not found")
      if (bay.status === "AVAILABLE") {
        await tx.bed.update({ where: { id: bay.id }, data: { status: "OCCUPIED" } })
      }
    }

    return row
  })

  revalidateEr(visit.id, visit.patientId)
  const escalate = warning ? needsEscalation(warning) : false
  return actionOk(
    {
      id: updated.id,
      level: data.level,
      earlyWarningScore: warning?.score ?? null,
    },
    escalate
      ? `${updated.erNo} triaged — early warning score ${warning?.score}, escalate now`
      : `${updated.erNo} triaged`
  )
})

export const startErTreatment = protectedAction<unknown, { id: string }>(
  "emergency:triage",
  async (context, input) => {
    const parsed = erStatusSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const visit = await prisma.emergencyVisit.findUnique({
      where: { id: data.visitId },
      select: { id: true, erNo: true, patientId: true, status: true },
    })
    if (!visit) return actionError("ER visit not found.", { code: "NOT_FOUND" })
    if (visit.status === "DISPOSED" || visit.status === "LEFT_WITHOUT_BEING_SEEN") {
      return actionError("This attendance is already closed.", { code: "CONFLICT" })
    }
    if (!visit.status.match(/WAITING|TRIAGED|IN_TREATMENT|OBSERVATION/)) {
      return actionError("That status does not apply to an open attendance.", { code: "VALIDATION" })
    }

    await prisma.emergencyVisit.update({
      where: { id: visit.id },
      data: {
        status: data.status,
        attendingId: data.attendingId ?? context.userId,
      },
    })

    revalidateEr(visit.id, visit.patientId)
    return actionOk(
      { id: visit.id },
      data.status === "OBSERVATION" ? `${visit.erNo} moved to observation` : `${visit.erNo} in treatment`
    )
  }
)

export const disposeErVisit = protectedAction<
  unknown,
  { id: string; disposition: string }
>("emergency:triage", async (context, input) => {
  const parsed = erDispositionSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const visit = await prisma.emergencyVisit.findUnique({
    where: { id: data.visitId },
    select: {
      id: true,
      erNo: true,
      patientId: true,
      encounterId: true,
      bayId: true,
      status: true,
      organizationId: true,
      facilityId: true,
      triagedAt: true,
    },
  })
  if (!visit) return actionError("ER visit not found.", { code: "NOT_FOUND" })
  if (visit.status === "DISPOSED" || visit.status === "LEFT_WITHOUT_BEING_SEEN") {
    return actionError("This attendance is already closed.", { code: "CONFLICT" })
  }
  if (!visit.triagedAt) {
    return actionError("Triage the patient before deciding the disposition.", { code: "CONFLICT" })
  }
  if (data.disposition === "ADMITTED" && !data.admissionId) {
    return actionError("Admit the patient first and give the disposition the admission.", {
      code: "VALIDATION",
    })
  }

  await prisma.$transaction(async (tx) => {
    await tx.emergencyVisit.update({
      where: { id: visit.id },
      data: {
        status: "DISPOSED",
        disposition: data.disposition,
        dispositionNote: data.note || null,
        disposedAt: new Date(),
        disposedById: context.userId,
        admissionId: data.admissionId ?? null,
      },
    })

    // The bay is free for the next patient, but only cleaned once housekeeping
    // has seen it — exactly the rule the ward beds follow.
    if (visit.bayId) {
      await markBedForCleaning(tx, {
        bedId: visit.bayId,
        reason: "ER bay released on disposition",
      })
    }
  })

  revalidateEr(visit.id, visit.patientId)
  return actionOk({ id: visit.id, disposition: data.disposition }, `${visit.erNo} disposed`)
})

export const markErLeftWithoutBeingSeen = protectedAction<unknown, { id: string }>(
  "emergency:triage",
  async (context, input) => {
    const parsed = erLeaveSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const visit = await prisma.emergencyVisit.findUnique({
      where: { id: data.visitId },
      select: { id: true, erNo: true, patientId: true, bayId: true, status: true },
    })
    if (!visit) return actionError("ER visit not found.", { code: "NOT_FOUND" })
    if (visit.status === "DISPOSED") {
      return actionError("This attendance already has a disposition.", { code: "CONFLICT" })
    }

    await prisma.$transaction(async (tx) => {
      await tx.emergencyVisit.update({
        where: { id: visit.id },
        data: {
          status: "LEFT_WITHOUT_BEING_SEEN",
          dispositionNote: data.reason || null,
          disposedAt: new Date(),
          disposedById: context.userId,
        },
      })
      if (visit.bayId) {
        await markBedForCleaning(tx, {
          bedId: visit.bayId,
          reason: "ER bay released without being seen",
        })
      }
    })

    revalidateEr(visit.id, visit.patientId)
    return actionOk({ id: visit.id }, `${visit.erNo} closed as left without being seen`)
  }
)

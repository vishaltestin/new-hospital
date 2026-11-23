"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import { accrueBedNights } from "@/lib/billing/charges"
import { ConflictError, NotFoundError } from "@/lib/errors"
import {
  assignBed,
  loadAllocatableBed,
  releaseBedForAdmission,
} from "@/lib/ipd/beds"
import {
  closeEncounterInTx,
  ensureEncounterInTx,
} from "@/lib/clinical/encounter"
import {
  admitPatientSchema,
  bedSchema,
  bedStatusSchema,
  dischargePatientSchema,
  transferBedSchema,
  wardSchema,
  type AdmitPatientInput,
  type BedInput,
  type DischargePatientInput,
  type WardInput,
} from "@/lib/validation/clinical"
import { dateOnlyUtc, todayISO } from "@/lib/time/zone"
import { withTx } from "@/lib/db/tx"

function revalidateIpd(admissionId?: string) {
  revalidatePath("/ipd")
  revalidatePath("/ipd/wards")
  if (admissionId) revalidatePath(`/ipd/${admissionId}`)
}

/**
 * Admits a patient: allocates the bed, opens the inpatient encounter and records
 * the admission in one transaction, so a half-admitted patient cannot exist.
 */
export const admitPatient = protectedAction<
  AdmitPatientInput,
  { id: string; admissionNo: string; encounterId: string }
>("ipd:admit", async (context, input) => {
  const parsed = admitPatientSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  if (!context.organizationId) {
    return actionError("Your account is not attached to an organisation.", {
      code: "FORBIDDEN",
    })
  }

  const [patient, bed] = await Promise.all([
    prisma.patient.findUnique({
      where: { id: data.patientId },
      select: {
        id: true,
        facilityId: true,
        organizationId: true,
        firstName: true,
        lastName: true,
      },
    }),
    prisma.bed.findUnique({
      where: { id: data.bedId },
      select: { id: true, wardId: true },
    }),
  ])

  if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })
  if (!bed) return actionError("Bed not found.", { code: "NOT_FOUND" })
  if (bed.wardId !== data.wardId) {
    return actionError("That bed belongs to a different ward.", {
      code: "VALIDATION",
    })
  }

  const alreadyAdmitted = await prisma.admission.findFirst({
    where: { patientId: patient.id, status: "ADMITTED" },
    select: { id: true, admissionNo: true },
  })
  if (alreadyAdmitted) {
    return actionError(
      `${patient.firstName} ${patient.lastName} is already admitted (${alreadyAdmitted.admissionNo}). Discharge or transfer the current stay first.`,
      { code: "CONFLICT" }
    )
  }

  try {
    const result = await withTx(async (tx) => {
      // Reserved first, so admissions queue up and the re-check below sees a
      // stay opened a moment ago at another nursing station.
      const sequence = await consumeSequence(tx, "ipd.admission")
      const openStay = await tx.admission.findFirst({
        where: { patientId: patient.id, status: "ADMITTED" },
        select: { admissionNo: true },
      })
      if (openStay) {
        throw new ConflictError(
          `${patient.firstName} ${patient.lastName} was just admitted (${openStay.admissionNo}) from another station.`
        )
      }

      const admission = await tx.admission.create({
        data: {
          admissionNo: sequence.formatted,
          organizationId: patient.organizationId,
          facilityId: patient.facilityId ?? context.facilityId ?? "",
          patientId: patient.id,
          departmentId: data.departmentId || null,
          wardId: data.wardId,
          bedId: null,
          admittingDoctorId: data.admittingDoctorId || null,
          type: data.type,
          status: "ADMITTED",
          reason: data.reason,
          notes: data.notes || null,
          expectedStayDays: data.expectedStayDays ?? null,
          depositAmount: data.depositAmount,
          createdById: context.userId,
        },
        select: { id: true, admissionNo: true },
      })

      await assignBed(tx, {
        admissionId: admission.id,
        patientId: patient.id,
        bedId: data.bedId,
        assignedById: context.userId,
        reason: "Admission",
      })

      // The deposit is real money: it is recorded as an advance on the patient's
      // account, and applied against the bill when one is raised.
      if (data.depositAmount > 0) {
        const depositSequence = await consumeSequence(tx, "billing.payment")
        await tx.payment.create({
          data: {
            paymentNo: depositSequence.formatted,
            organizationId: patient.organizationId,
            facilityId: patient.facilityId ?? context.facilityId ?? "",
            patientId: patient.id,
            amount: data.depositAmount,
            method: "CASH",
            status: "COMPLETED",
            isAdvance: true,
            unappliedAmount: data.depositAmount,
            receivedById: context.userId,
            notes: `Admission deposit — ${admission.admissionNo}`,
          },
        })
      }

      const encounter = await ensureEncounterInTx(tx, {
        organizationId: patient.organizationId,
        facilityId: patient.facilityId ?? context.facilityId ?? "",
        patientId: patient.id,
        doctorProfileId: null,
        departmentId: data.departmentId || null,
        admissionId: admission.id,
        type: "IPD",
        chiefComplaint: data.reason,
        createdById: context.userId,
      })

      // Opening note, so the chart is never empty on admission.
      await tx.clinicalNote.create({
        data: {
          encounterId: encounter.id,
          admissionId: admission.id,
          patientId: patient.id,
          type: "ADMISSION",
          status: "DRAFT",
          title: "Admission note",
          body: data.reason,
          authorId: context.userId,
        },
      })

      return { ...admission, encounterId: encounter.id }
    })

    revalidateIpd(result.id)
    revalidatePath(`/patients/${patient.id}`)
    return actionOk(
      result,
      `${patient.firstName} admitted — ${result.admissionNo}.`
    )
  } catch (error) {
    if (error instanceof ConflictError) {
      return actionError(error.message, { code: "CONFLICT" })
    }
    if (error instanceof NotFoundError) {
      return actionError(
        `Admission numbering is not configured (${error.message}). Run the seed.`,
        { code: "CONFLICT" }
      )
    }
    throw error
  }
})

/** Moves an admitted patient to another bed, keeping the occupancy history. */
export const transferBed = protectedAction<
  z.infer<typeof transferBedSchema>,
  { bedCode: string; wardName: string }
>("ipd:transfer", async (context, input) => {
  const parsed = transferBedSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const admission = await prisma.admission.findUnique({
    where: { id: parsed.data.admissionId },
    select: { id: true, patientId: true, status: true, bedId: true },
  })
  if (!admission)
    return actionError("Admission not found.", { code: "NOT_FOUND" })
  if (admission.status !== "ADMITTED") {
    return actionError("Only current inpatients can be transferred.", {
      code: "CONFLICT",
    })
  }
  if (admission.bedId === parsed.data.bedId) {
    return actionError("The patient is already in that bed.", {
      code: "VALIDATION",
    })
  }

  try {
    const bed = await withTx(async (tx) => {
      await loadAllocatableBed(tx, parsed.data.bedId)
      return assignBed(tx, {
        admissionId: admission.id,
        patientId: admission.patientId,
        bedId: parsed.data.bedId,
        assignedById: context.userId,
        reason: parsed.data.reason || "Transfer",
      })
    })

    revalidateIpd(admission.id)
    return actionOk(
      { bedCode: bed.code, wardName: bed.ward.name },
      `Transferred to ${bed.ward.name} bed ${bed.code}.`
    )
  } catch (error) {
    if (error instanceof ConflictError) {
      return actionError(error.message, { code: "CONFLICT" })
    }
    throw error
  }
})

/**
 * Discharges the patient: writes the summary note, releases the bed for cleaning
 * and closes the inpatient encounter — all or nothing.
 */
export const dischargePatient = protectedAction<
  DischargePatientInput,
  { id: string; admissionNo: string }
>("ipd:discharge", async (context, input) => {
  const parsed = dischargePatientSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const admission = await prisma.admission.findUnique({
    where: { id: data.admissionId },
    select: {
      id: true,
      admissionNo: true,
      patientId: true,
      status: true,
      admittedAt: true,
    },
  })
  if (!admission)
    return actionError("Admission not found.", { code: "NOT_FOUND" })
  if (admission.status !== "ADMITTED") {
    return actionError("This admission is already closed.", {
      code: "CONFLICT",
    })
  }

  const drafts = await prisma.clinicalNote.count({
    where: { admissionId: admission.id, status: "DRAFT" },
  })
  if (drafts > 0) {
    return actionError(
      `${drafts} note${drafts === 1 ? " is" : "s are"} still unsigned. Sign them before discharge.`,
      { code: "CONFLICT" }
    )
  }

  const now = new Date()

  try {
    await withTx(async (tx) => {
      await tx.admission.update({
        where: { id: admission.id },
        data: {
          status: "DISCHARGED",
          dischargedAt: now,
          dischargeType: data.dischargeType,
          dischargeSummary: data.dischargeSummary,
          followUpDate: data.followUpDateISO
            ? dateOnlyUtc(data.followUpDateISO)
            : null,
          dischargedById: context.userId,
        },
      })

      // Every night up to tonight is billable — accrued before the bed is released
      // so the bill reflects the stay that actually happened.
      const stays = await tx.bedAssignment.findMany({
        where: { admissionId: admission.id },
        orderBy: { startedAt: "asc" },
        select: {
          id: true,
          startedAt: true,
          endedAt: true,
          bed: {
            select: { code: true, dailyRate: true, ward: { select: { name: true } } },
          },
        },
      })
      for (const stay of stays) {
        await accrueBedNights(tx, {
          organizationId: context.organizationId ?? "",
          facilityId: context.facilityId ?? "",
          patientId: admission.patientId,
          admissionId: admission.id,
          createdById: context.userId,
          assignment: {
            id: stay.id,
            startedAt: stay.startedAt,
            endedAt: stay.endedAt,
            bed: {
              code: stay.bed.code,
              nightlyRate: Number(stay.bed.dailyRate),
              ward: stay.bed.ward,
            },
          },
          through: now,
        })
      }

      await releaseBedForAdmission(tx, { admissionId: admission.id, at: now })

      const encounters = await tx.encounter.findMany({
        where: { admissionId: admission.id, status: { not: "CLOSED" } },
        select: { id: true },
      })

      for (const encounter of encounters) {
        await tx.clinicalNote.create({
          data: {
            encounterId: encounter.id,
            admissionId: admission.id,
            patientId: admission.patientId,
            type: "DISCHARGE",
            status: "SIGNED",
            title: "Discharge summary",
            body: data.dischargeSummary,
            authorId: context.userId,
            signedById: context.userId,
            signedAt: now,
          },
        })
        await closeEncounterInTx(tx, { encounterId: encounter.id, at: now })
      }
    })

    revalidateIpd(admission.id)
    revalidatePath(`/patients/${admission.patientId}`)
    return actionOk(
      { id: admission.id, admissionNo: admission.admissionNo },
      `Discharged — ${admission.admissionNo} closed.`
    )
  } catch (error) {
    if (error instanceof ConflictError) {
      return actionError(error.message, { code: "CONFLICT" })
    }
    throw error
  }
})

// ─── Ward & bed master data ──────────────────────────────────────────────────

export const createWard = protectedAction<WardInput, { id: string }>(
  "ward:manage",
  async (context, input) => {
    const parsed = wardSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    if (!context.facilityId) {
      return actionError("Your account has no facility assigned.", {
        code: "FORBIDDEN",
      })
    }

    const existing = await prisma.ward.findFirst({
      where: { facilityId: context.facilityId, code: parsed.data.code },
      select: { id: true },
    })
    if (existing) {
      return actionError(`Ward code ${parsed.data.code} is already in use.`, {
        code: "CONFLICT",
      })
    }

    const ward = await prisma.ward.create({
      data: {
        facilityId: context.facilityId,
        departmentId: parsed.data.departmentId || null,
        code: parsed.data.code,
        name: parsed.data.name,
        type: parsed.data.type,
        floor: parsed.data.floor || null,
        phone: parsed.data.phone || null,
      },
      select: { id: true },
    })

    revalidateIpd()
    return actionOk(ward, `Ward ${parsed.data.name} created.`)
  }
)

export const createBed = protectedAction<BedInput, { id: string }>(
  "ward:manage",
  async (_context, input) => {
    const parsed = bedSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const ward = await prisma.ward.findUnique({
      where: { id: parsed.data.wardId },
      select: { id: true, name: true },
    })
    if (!ward) return actionError("Ward not found.", { code: "NOT_FOUND" })

    const existing = await prisma.bed.findFirst({
      where: { wardId: ward.id, code: parsed.data.code },
      select: { id: true },
    })
    if (existing) {
      return actionError(
        `Bed ${parsed.data.code} already exists in ${ward.name}.`,
        {
          code: "CONFLICT",
        }
      )
    }

    const bed = await prisma.bed.create({
      data: {
        wardId: ward.id,
        code: parsed.data.code,
        roomNo: parsed.data.roomNo || null,
        dailyRate: parsed.data.dailyRate,
      },
      select: { id: true },
    })

    revalidateIpd()
    return actionOk(bed, `Bed ${parsed.data.code} added to ${ward.name}.`)
  }
)

/** Housekeeping / bed management: flip a bed's availability. */
export const setBedStatus = protectedAction<
  z.infer<typeof bedStatusSchema>,
  null
>(["bed:assign", "bed:release", "ward:manage"], async (_context, input) => {
  const parsed = bedStatusSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const bed = await prisma.bed.findUnique({
    where: { id: parsed.data.bedId },
    select: { id: true, code: true, status: true },
  })
  if (!bed) return actionError("Bed not found.", { code: "NOT_FOUND" })

  if (bed.status === "OCCUPIED" && parsed.data.status !== "OCCUPIED") {
    const live = await prisma.bedAssignment.findFirst({
      where: { bedId: bed.id, endedAt: null },
      select: { id: true },
    })
    if (live) {
      return actionError(
        "That bed is held by an inpatient. Transfer or discharge them first.",
        { code: "CONFLICT" }
      )
    }
  }

  if (parsed.data.status === "OCCUPIED" && bed.status !== "OCCUPIED") {
    return actionError(
      "Beds become occupied through admission or transfer, not by hand — record the patient first.",
      { code: "VALIDATION" }
    )
  }

  await prisma.bed.update({
    where: { id: bed.id },
    data: { status: parsed.data.status },
  })

  revalidateIpd()
  return actionOk(
    null,
    `Bed ${bed.code} marked ${parsed.data.status.toLowerCase()}.`
  )
})

/** Ward closure: hides the ward from the admission picker without deleting it. */
export const setWardActive = protectedAction<
  { wardId: string; isActive: boolean },
  null
>("ward:manage", async (_context, input) => {
  const ward = await prisma.ward.findUnique({
    where: { id: input.wardId },
    select: { id: true, name: true, isActive: true },
  })
  if (!ward) return actionError("Ward not found.", { code: "NOT_FOUND" })
  if (!input.isActive) {
    const occupied = await prisma.bed.count({
      where: { wardId: ward.id, status: "OCCUPIED" },
    })
    if (occupied > 0) {
      return actionError(
        `${ward.name} still has ${occupied} occupied bed${occupied === 1 ? "" : "s"}.`,
        { code: "CONFLICT" }
      )
    }
  }

  await prisma.ward.update({
    where: { id: ward.id },
    data: { isActive: input.isActive },
  })
  revalidateIpd()
  return actionOk(
    null,
    `${ward.name} ${input.isActive ? "reopened" : "closed"}.`
  )
})

/** Admit-from-OPD helper used by the encounter page. */
export const currentAdmissionForPatient = protectedAction<
  { patientId: string },
  { id: string; admissionNo: string } | null
>("ipd:read", async (_context, input) => {
  const admission = await prisma.admission.findFirst({
    where: { patientId: input.patientId, status: "ADMITTED" },
    orderBy: { admittedAt: "desc" },
    select: { id: true, admissionNo: true },
  })
  return actionOk(admission)
})

export const reopenBed = protectedAction<{ bedId: string }, null>(
  ["bed:release", "ward:manage"],
  async (_context, input) => {
    const bed = await prisma.bed.findUnique({
      where: { id: input.bedId },
      select: { id: true, code: true, status: true },
    })
    if (!bed) return actionError("Bed not found.", { code: "NOT_FOUND" })

    const live = await prisma.bedAssignment.findFirst({
      where: { bedId: bed.id, endedAt: null },
      select: { id: true },
    })
    if (live) {
      return actionError("That bed still has a patient in it.", {
        code: "CONFLICT",
      })
    }

    await prisma.bed.update({
      where: { id: bed.id },
      data: { status: "AVAILABLE" },
    })
    revalidateIpd()
    return actionOk(null, `Bed ${bed.code} is ready.`)
  }
)

/** Today's date in the hospital's timezone — used by the discharge form default. */
export const clinicalToday = protectedAction<null, string>(
  "ipd:read",
  async (context) => actionOk(todayISO(context.organization?.timezone))
)

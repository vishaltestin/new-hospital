"use server"

/**
 * Blood bank actions.
 *
 * The chain is deliberately narrow, because every link is the last line of defence
 * before blood reaches a patient:
 *
 *   donor → unit (screened) → request → crossmatch → release → transfused
 *
 * A unit can be released only when it is available, unexpired, fully screened
 * negative and ABO-compatible with the request; `requireIssuableUnit` and
 * `isAboCompatible` enforce the first three and the fourth respectively, and both
 * run server-side before any write.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import {
  bloodUnitSchema,
  crossmatchResultSchema,
  crossmatchSchema,
  donorSchema,
  releaseUnitSchema,
  transfusionRequestSchema,
  unitScreeningSchema,
} from "@/lib/validation/pharmacy"
import { isAboCompatible, requireIssuableUnit } from "@/lib/pharmacy/stock"

const DAY_MS = 86_400_000

/** Shelf life by component, in days. */
const SHELF_LIFE_DAYS: Record<string, number> = {
  WHOLE_BLOOD: 35,
  PRBC: 42,
  FFP: 365,
  PLATELETS: 5,
  CRYOPRECIPITATE: 365,
}

function revalidateBloodBank(input: { patientId?: string; requestId?: string }) {
  revalidatePath("/blood-bank")
  revalidatePath("/blood-bank/units")
  if (input.requestId) revalidatePath(`/blood-bank/${input.requestId}`)
  if (input.patientId) revalidatePath(`/patients/${input.patientId}`)
}

// ─── Donors & units ─────────────────────────────────────────────────────────

export const registerDonor = protectedAction<
  unknown,
  { id: string; donorNo: string }
>("bloodbank:donor", async (context, input) => {
  const parsed = donorSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data
  if (!context.organizationId || !context.facilityId) {
    return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
  }

  const donor = await prisma.$transaction(async (tx) => {
    const sequence = await consumeSequence(tx, "blood.donor")
    return tx.bloodDonor.create({
      data: {
        donorNo: sequence.formatted,
        organizationId: context.organizationId!,
        facilityId: context.facilityId!,
        name: data.name,
        phone: data.phone || null,
        gender: data.gender,
        bloodGroup: data.bloodGroup,
        donorType: data.donorType,
        notes: data.notes || null,
      },
      select: { id: true, donorNo: true },
    })
  })

  revalidateBloodBank({})
  return actionOk(donor, `Donor ${donor.donorNo} registered.`)
})

export const collectBloodUnit = protectedAction<
  unknown,
  { id: string; unitNo: string; expiresAt: Date }
>("bloodbank:unit", async (context, input) => {
  const parsed = bloodUnitSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data
  if (!context.organizationId || !context.facilityId) {
    return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
  }

  const collectedAt = data.collectedAtISO ? new Date(data.collectedAtISO) : new Date()
  if (Number.isNaN(collectedAt.getTime())) {
    return actionError("Enter a valid collection date.", { code: "VALIDATION" })
  }
  const shelfLife = SHELF_LIFE_DAYS[data.component] ?? 35
  const expiresAt = new Date(collectedAt.getTime() + shelfLife * DAY_MS)

  const unit = await prisma.$transaction(async (tx) => {
    const sequence = await consumeSequence(tx, "blood.unit")
    const created = await tx.bloodUnit.create({
      data: {
        unitNo: sequence.formatted,
        organizationId: context.organizationId!,
        facilityId: context.facilityId!,
        donorId: data.donorId ?? null,
        bloodGroup: data.bloodGroup,
        component: data.component,
        volumeMl: data.volumeMl,
        collectedAt,
        expiresAt,
        storageLocation: data.storageLocation || null,
        status: "AVAILABLE",
      },
      select: { id: true, unitNo: true, expiresAt: true },
    })

    if (data.donorId) {
      await tx.bloodDonor.update({
        where: { id: data.donorId },
        data: { lastDonationAt: collectedAt },
      })
    }
    return created
  })

  revalidateBloodBank({})
  return actionOk(
    unit,
    `Unit ${unit.unitNo} collected — expires ${expiresAt.toISOString().slice(0, 10)}. Screening is pending.`
  )
})

export const screenBloodUnit = protectedAction<
  unknown,
  { id: string; clean: boolean }
>("bloodbank:unit", async (context, input) => {
  const parsed = unitScreeningSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const unit = await prisma.bloodUnit.findUnique({
    where: { id: data.unitId },
    select: { id: true, unitNo: true, status: true },
  })
  if (!unit) return actionError("Unit not found.", { code: "NOT_FOUND" })
  if (unit.status === "ISSUED" || unit.status === "TRANSFUSED") {
    return actionError("This unit has already been issued.", { code: "CONFLICT" })
  }

  const results = [data.hiv, data.hbv, data.hcv, data.vdrl, data.malaria]
  const positive = results.includes("POSITIVE")
  const pending = results.includes("PENDING")

  await prisma.bloodUnit.update({
    where: { id: unit.id },
    data: {
      hiv: data.hiv,
      hbv: data.hbv,
      hcv: data.hcv,
      vdrl: data.vdrl,
      malaria: data.malaria,
      screenedAt: pending ? null : new Date(),
      screenedById: pending ? null : context.userId,
      // A reactive unit is quarantined immediately; it can never be issued.
      status: positive ? "DISCARDED" : unit.status === "DISCARDED" ? "DISCARDED" : "AVAILABLE",
    },
  })

  revalidateBloodBank({})
  return actionOk(
    { id: unit.id, clean: !positive && !pending },
    positive
      ? `Unit ${unit.unitNo} is reactive and has been quarantined.`
      : pending
        ? `Screening for ${unit.unitNo} is still incomplete.`
        : `Unit ${unit.unitNo} is screen-negative and available.`
  )
})

export const discardBloodUnit = protectedAction<unknown, { id: string }>(
  "bloodbank:unit",
  async (_context, input) => {
    const { unitId, reason } = input as { unitId?: string; reason?: string }
    if (!unitId) return actionError("Unit is required.", { code: "VALIDATION" })
    if (!reason || reason.trim().length < 3) {
      return actionError("Give a reason for discarding the unit.", { code: "VALIDATION" })
    }

    const unit = await prisma.bloodUnit.findUnique({
      where: { id: unitId },
      select: { id: true, unitNo: true, status: true },
    })
    if (!unit) return actionError("Unit not found.", { code: "NOT_FOUND" })
    if (unit.status === "ISSUED" || unit.status === "TRANSFUSED") {
      return actionError("An issued unit cannot be discarded here.", { code: "CONFLICT" })
    }

    await prisma.bloodUnit.update({
      where: { id: unit.id },
      data: { status: "DISCARDED", notes: reason.trim() },
    })

    revalidateBloodBank({})
    return actionOk({ id: unit.id }, `Unit ${unit.unitNo} discarded.`)
  }
)

// ─── Requests & crossmatch ──────────────────────────────────────────────────

export const createTransfusionRequest = protectedAction<
  unknown,
  { id: string; requestNo: string }
>("bloodbank:read", async (context, input) => {
  const parsed = transfusionRequestSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data
  if (!context.organizationId || !context.facilityId) {
    return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
  }

  const patient = await prisma.patient.findUnique({
    where: { id: data.patientId },
    select: { id: true },
  })
  if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })

  const request = await prisma.$transaction(async (tx) => {
    const sequence = await consumeSequence(tx, "blood.request")
    return tx.transfusionRequest.create({
      data: {
        requestNo: sequence.formatted,
        organizationId: context.organizationId!,
        facilityId: context.facilityId!,
        patientId: patient.id,
        encounterId: data.encounterId ?? null,
        admissionId: data.admissionId ?? null,
        bloodGroup: data.bloodGroup,
        component: data.component,
        unitsRequested: data.unitsRequested,
        urgency: data.urgency,
        indication: data.indication || null,
        haemoglobin: data.haemoglobin,
        requestedById: context.userId,
      },
      select: { id: true, requestNo: true },
    })
  })

  revalidateBloodBank({ patientId: patient.id, requestId: request.id })
  return actionOk(request, `Request ${request.requestNo} raised for ${data.unitsRequested} unit(s).`)
})

export const crossmatchUnit = protectedAction<
  unknown,
  { crossmatchId: string; compatible: boolean }
>("bloodbank:crossmatch", async (context, input) => {
  const parsed = crossmatchSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const [request, unit] = await Promise.all([
    prisma.transfusionRequest.findUnique({
      where: { id: data.requestId },
      select: {
        id: true,
        requestNo: true,
        patientId: true,
        bloodGroup: true,
        component: true,
        status: true,
      },
    }),
    prisma.bloodUnit.findUnique({
      where: { id: data.unitId },
      select: {
        id: true,
        unitNo: true,
        bloodGroup: true,
        component: true,
        status: true,
        expiresAt: true,
        hiv: true,
        hbv: true,
        hcv: true,
        vdrl: true,
        malaria: true,
      },
    }),
  ])

  if (!request) return actionError("Request not found.", { code: "NOT_FOUND" })
  if (!unit) return actionError("Unit not found.", { code: "NOT_FOUND" })
  if (request.status === "ISSUED" || request.status === "TRANSFUSED") {
    return actionError("Blood has already been issued for this request.", { code: "CONFLICT" })
  }

  const issuable = requireIssuableUnit(unit, new Date())
  if (!issuable.ok) {
    return actionError(`Unit ${unit.unitNo} cannot be used: ${issuable.reason}.`, {
      code: "CONFLICT",
    })
  }
  if (unit.component !== request.component) {
    return actionError(
      `Unit ${unit.unitNo} is ${unit.component} but the request is for ${request.component}.`,
      { code: "VALIDATION" }
    )
  }

  const aboOk = isAboCompatible(unit.bloodGroup, request.bloodGroup, request.component)

  const crossmatch = await prisma.$transaction(async (tx) => {
    const created = await tx.crossMatch.upsert({
      where: { requestId_unitId: { requestId: request.id, unitId: unit.id } },
      update: {
        status: aboOk ? "COMPATIBLE" : "INCOMPATIBLE",
        method: data.method || "Gel column",
        crossmatchedAt: new Date(),
        crossmatchedById: context.userId,
      },
      create: {
        requestId: request.id,
        unitId: unit.id,
        status: aboOk ? "COMPATIBLE" : "INCOMPATIBLE",
        method: data.method || "Gel column",
        crossmatchedAt: new Date(),
        crossmatchedById: context.userId,
      },
      select: { id: true },
    })

    await tx.transfusionRequest.update({
      where: { id: request.id },
      data: { status: aboOk ? "CROSSMATCHED" : "REQUESTED" },
    })

    return created
  })

  revalidateBloodBank({ patientId: request.patientId, requestId: request.id })

  return actionOk(
    { crossmatchId: crossmatch.id, compatible: aboOk },
    aboOk
      ? `Unit ${unit.unitNo} is compatible with ${request.requestNo}.`
      : `Unit ${unit.unitNo} (${unit.bloodGroup}) is not ABO compatible with ${request.bloodGroup} — do not issue.`
  )
})

export const releaseBloodUnit = protectedAction<
  unknown,
  { unitNo: string }
>("bloodbank:issue", async (context, input) => {
  const parsed = releaseUnitSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const crossmatch = await prisma.crossMatch.findUnique({
    where: { id: parsed.data.crossmatchId },
    select: {
      id: true,
      status: true,
      unitId: true,
      unit: {
        select: {
          id: true,
          unitNo: true,
          status: true,
          expiresAt: true,
          hiv: true,
          hbv: true,
          hcv: true,
          vdrl: true,
          malaria: true,
        },
      },
      request: {
        select: {
          id: true,
          requestNo: true,
          patientId: true,
          status: true,
          unitsRequested: true,
          _count: { select: { crossmatches: { where: { status: "RELEASED" } } } },
        },
      },
    },
  })
  if (!crossmatch) return actionError("Crossmatch not found.", { code: "NOT_FOUND" })
  if (crossmatch.status !== "COMPATIBLE") {
    return actionError("Only a compatible unit can be released.", { code: "CONFLICT" })
  }

  const issuable = requireIssuableUnit(crossmatch.unit, new Date())
  if (!issuable.ok) {
    return actionError(`Unit ${crossmatch.unit.unitNo} cannot be issued: ${issuable.reason}.`, {
      code: "CONFLICT",
    })
  }

  const issuedCount = crossmatch.request._count.crossmatches
  if (issuedCount >= crossmatch.request.unitsRequested) {
    return actionError("All requested units have already been issued.", { code: "CONFLICT" })
  }

  await prisma.$transaction(async (tx) => {
    await tx.crossMatch.update({
      where: { id: crossmatch.id },
      data: {
        status: "RELEASED",
        releasedAt: new Date(),
        releasedById: context.userId,
        notes: parsed.data.notes || null,
      },
    })
    await tx.bloodUnit.update({
      where: { id: crossmatch.unit.id },
      data: { status: "ISSUED" },
    })

    const remaining = crossmatch.request.unitsRequested - (issuedCount + 1)
    await tx.transfusionRequest.update({
      where: { id: crossmatch.request.id },
      data: { status: remaining <= 0 ? "ISSUED" : "RESERVED" },
    })
  })

  revalidateBloodBank({
    patientId: crossmatch.request.patientId,
    requestId: crossmatch.request.id,
  })

  return actionOk(
    { unitNo: crossmatch.unit.unitNo },
    `Unit ${crossmatch.unit.unitNo} issued against ${crossmatch.request.requestNo}.`
  )
})

export const markTransfused = protectedAction<unknown, { id: string }>(
  "bloodbank:issue",
  async (_context, input) => {
    const { requestId } = input as { requestId?: string }
    if (!requestId) return actionError("Request is required.", { code: "VALIDATION" })

    const request = await prisma.transfusionRequest.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        requestNo: true,
        patientId: true,
        status: true,
        crossmatches: { where: { status: "RELEASED" }, select: { unitId: true } },
      },
    })
    if (!request) return actionError("Request not found.", { code: "NOT_FOUND" })
    if (request.status !== "ISSUED") {
      return actionError("Issue the blood before recording the transfusion.", {
        code: "CONFLICT",
      })
    }

    await prisma.$transaction(async (tx) => {
      await tx.transfusionRequest.update({
        where: { id: request.id },
        data: { status: "TRANSFUSED" },
      })
      await tx.bloodUnit.updateMany({
        where: { id: { in: request.crossmatches.map((row) => row.unitId) } },
        data: { status: "TRANSFUSED" },
      })
    })

    revalidateBloodBank({ patientId: request.patientId, requestId: request.id })
    return actionOk({ id: request.id }, `Transfusion recorded for ${request.requestNo}.`)
  }
)

export const cancelTransfusionRequest = protectedAction<unknown, { id: string }>(
  "bloodbank:read",
  async (_context, input) => {
    const { requestId } = input as { requestId?: string }
    if (!requestId) return actionError("Request is required.", { code: "VALIDATION" })

    const request = await prisma.transfusionRequest.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        requestNo: true,
        patientId: true,
        status: true,
        crossmatches: { select: { id: true, unitId: true, status: true } },
      },
    })
    if (!request) return actionError("Request not found.", { code: "NOT_FOUND" })
    if (request.status === "ISSUED" || request.status === "TRANSFUSED") {
      return actionError("Blood has already left the bank; the request cannot be cancelled.", {
        code: "CONFLICT",
      })
    }

    await prisma.$transaction(async (tx) => {
      await tx.transfusionRequest.update({
        where: { id: request.id },
        data: { status: "CANCELLED" },
      })
      // Units that were only reserved go back to the shelf.
      for (const crossmatch of request.crossmatches) {
        if (crossmatch.status !== "RELEASED") {
          await tx.bloodUnit.updateMany({
            where: { id: crossmatch.unitId, status: "RESERVED" },
            data: { status: "AVAILABLE" },
          })
        }
      }
    })

    revalidateBloodBank({ patientId: request.patientId, requestId: request.id })
    return actionOk({ id: request.id }, `Request ${request.requestNo} cancelled.`)
  }
)

export const crossmatchResult = protectedAction<unknown, { id: string }>(
  "bloodbank:crossmatch",
  async (context, input) => {
    const parsed = crossmatchResultSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const crossmatch = await prisma.crossMatch.findUnique({
      where: { id: parsed.data.crossmatchId },
      select: { id: true, status: true, requestId: true, unitId: true },
    })
    if (!crossmatch) return actionError("Crossmatch not found.", { code: "NOT_FOUND" })
    if (crossmatch.status === "RELEASED") {
      return actionError("This unit has already been released.", { code: "CONFLICT" })
    }

    await prisma.$transaction(async (tx) => {
      await tx.crossMatch.update({
        where: { id: crossmatch.id },
        data: {
          status: parsed.data.status,
          notes: parsed.data.notes || null,
          crossmatchedAt: new Date(),
          crossmatchedById: context.userId,
        },
      })
      if (parsed.data.status === "INCOMPATIBLE") {
        await tx.bloodUnit.updateMany({
          where: { id: crossmatch.unitId, status: "RESERVED" },
          data: { status: "AVAILABLE" },
        })
      }
    })

    revalidateBloodBank({ requestId: crossmatch.requestId })
    return actionOk(
      { id: crossmatch.id },
      parsed.data.status === "COMPATIBLE" ? "Marked compatible." : "Marked incompatible."
    )
  }
)

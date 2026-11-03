"use server"

import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { chargeForConsultation } from "@/lib/billing/charges"
import { issueTokenSchema } from "@/lib/validation/appointment"
import { dateOnlyUtc, todayISO } from "@/lib/time/zone"
import type { SessionContext } from "@/lib/auth/session"
import {
  closeEncounterInTx,
  ensureEncounterInTx,
} from "@/lib/clinical/encounter"

const STATUS_PATH = "/opd"

/** The DoctorProfile owned by the signed-in clinician, if they have one. */
async function ownDoctorProfileId(
  context: SessionContext
): Promise<string | null> {
  const profile = await prisma.doctorProfile.findUnique({
    where: { userId: context.userId },
    select: { id: true },
  })
  return profile?.id ?? null
}

/**
 * Front-desk users (`opd:manage`) may act on any queue; a clinician may only act
 * on their own clinic. Without this a doctor holding `opd:consult` could pull
 * patients from a colleague's queue.
 */
async function queueScopeError(
  context: SessionContext,
  doctorProfileId: string
) {
  if (context.can("opd:manage")) return null
  const own = await ownDoctorProfileId(context)
  if (own !== doctorProfileId) {
    return actionError("You can only manage your own clinic queue.", {
      code: "FORBIDDEN",
    })
  }
  return null
}

async function nextTokenNumber(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  doctorProfileId: string,
  tokenDate: Date
) {
  const last = await tx.opdToken.findFirst({
    where: { doctorProfileId, tokenDate },
    orderBy: { tokenNo: "desc" },
    select: { tokenNo: true },
  })
  return (last?.tokenNo ?? 0) + 1
}

/**
 * Issues a token for a walk-in patient who has no prior appointment — the most
 * common path in an Indian OPD.
 */
export const issueWalkInToken = protectedAction<
  {
    patientId: string
    doctorProfileId: string
    priority: number
    notes?: string
  },
  { tokenNo: number; tokenId: string }
>("opd:manage", async (context, input) => {
  const parsed = issueTokenSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const doctor = await prisma.doctorProfile.findUnique({
    where: { id: parsed.data.doctorProfileId },
    select: {
      id: true,
      facilityId: true,
      departmentId: true,
      isActive: true,
      user: { select: { name: true } },
    },
  })

  if (!doctor || !doctor.isActive) {
    return actionError("Doctor not found.", { code: "NOT_FOUND" })
  }

  const tokenDate = dateOnlyUtc(todayISO(context.organization?.timezone))

  const existing = await prisma.opdToken.findFirst({
    where: {
      patientId: parsed.data.patientId,
      doctorProfileId: doctor.id,
      tokenDate,
      status: { in: ["WAITING", "CALLED", "IN_CONSULTATION"] },
    },
    select: { id: true, tokenNo: true },
  })

  if (existing) {
    return actionError(
      `This patient already holds token ${existing.tokenNo} in today's queue.`,
      { code: "CONFLICT" }
    )
  }

  const token = await prisma.$transaction(async (tx) =>
    tx.opdToken.create({
      data: {
        tokenNo: await nextTokenNumber(tx, doctor.id, tokenDate),
        tokenDate,
        facilityId: doctor.facilityId,
        patientId: parsed.data.patientId,
        doctorProfileId: doctor.id,
        departmentId: doctor.departmentId,
        status: "WAITING",
        priority: parsed.data.priority,
        notes: parsed.data.notes || null,
        issuedById: context.userId,
      },
      select: { id: true, tokenNo: true },
    })
  )

  revalidatePath(STATUS_PATH)
  return actionOk(
    { tokenNo: token.tokenNo, tokenId: token.id },
    `Token ${token.tokenNo} issued for ${doctor.user.name}.`
  )
})

/** Calls the next waiting patient: highest priority first, then lowest token. */
export const callNextToken = protectedAction<
  { doctorProfileId: string },
  { tokenNo: number; tokenId: string; patientId: string } | null
>(["opd:manage", "opd:consult"], async (context, input) => {
  const scope = await queueScopeError(context, input.doctorProfileId)
  if (scope) return scope

  const tokenDate = dateOnlyUtc(todayISO(context.organization?.timezone))

  const next = await prisma.opdToken.findFirst({
    where: {
      doctorProfileId: input.doctorProfileId,
      tokenDate,
      status: "WAITING",
    },
    orderBy: [{ priority: "desc" }, { tokenNo: "asc" }],
    select: { id: true, tokenNo: true, patientId: true },
  })

  if (!next) {
    return actionOk(null, "No patients are waiting.")
  }

  await prisma.opdToken.update({
    where: { id: next.id },
    data: { status: "CALLED", calledAt: new Date() },
  })

  revalidatePath(STATUS_PATH)
  return actionOk(
    { tokenNo: next.tokenNo, tokenId: next.id, patientId: next.patientId },
    `Now calling token ${next.tokenNo}.`
  )
})

export const recallToken = protectedAction<{ tokenId: string }, null>(
  ["opd:manage", "opd:consult"],
  async (context, input) => {
    const token = await prisma.opdToken.findUnique({
      where: { id: input.tokenId },
      select: { id: true, tokenNo: true, status: true, doctorProfileId: true },
    })
    if (!token) return actionError("Token not found.", { code: "NOT_FOUND" })

    const scope = await queueScopeError(context, token.doctorProfileId)
    if (scope) return scope

    await prisma.opdToken.update({
      where: { id: token.id },
      data: { status: "CALLED", calledAt: new Date(), skippedAt: null },
    })

    revalidatePath(STATUS_PATH)
    return actionOk(null, `Recalling token ${token.tokenNo}.`)
  }
)

export const skipToken = protectedAction<{ tokenId: string }, null>(
  ["opd:manage", "opd:consult"],
  async (context, input) => {
    const token = await prisma.opdToken.findUnique({
      where: { id: input.tokenId },
      select: { id: true, tokenNo: true, status: true, doctorProfileId: true },
    })
    if (!token) return actionError("Token not found.", { code: "NOT_FOUND" })

    const scope = await queueScopeError(context, token.doctorProfileId)
    if (scope) return scope
    if (token.status === "COMPLETED") {
      return actionError("Completed tokens cannot be skipped.", {
        code: "CONFLICT",
      })
    }

    await prisma.opdToken.update({
      where: { id: token.id },
      data: { status: "SKIPPED", skippedAt: new Date() },
    })

    revalidatePath(STATUS_PATH)
    return actionOk(
      null,
      `Token ${token.tokenNo} skipped — the patient can be recalled.`
    )
  }
)

/**
 * Doctor begins the consultation. Opens the clinical encounter for the visit in
 * the same transaction, so the chart exists the moment the patient is "in".
 */
export const startConsultation = protectedAction<
  { tokenId: string },
  { encounterId: string | null }
>("opd:consult", async (context, input) => {
  const token = await prisma.opdToken.findUnique({
    where: { id: input.tokenId },
    select: {
      id: true,
      tokenNo: true,
      appointmentId: true,
      doctorProfileId: true,
      patientId: true,
      facilityId: true,
      departmentId: true,
      appointment: {
        select: {
          fee: true,
          doctorProfile: { select: { user: { select: { name: true } } } },
        },
      },
    },
  })
  if (!token) return actionError("Token not found.", { code: "NOT_FOUND" })

  const scope = await queueScopeError(context, token.doctorProfileId)
  if (scope) return scope

  const encounterId = await prisma.$transaction(async (tx) => {
    const startedAt = new Date()

    await tx.opdToken.update({
      where: { id: token.id },
      data: { status: "IN_CONSULTATION", startedAt },
    })

    if (token.appointmentId) {
      await tx.appointment.update({
        where: { id: token.appointmentId },
        data: { status: "IN_CONSULTATION", startedAt },
      })
    }

    const encounter = await ensureEncounterInTx(tx, {
      organizationId: context.organizationId ?? "",
      facilityId: token.facilityId,
      patientId: token.patientId,
      doctorProfileId: token.doctorProfileId,
      departmentId: token.departmentId,
      appointmentId: token.appointmentId,
      type: "OPD",
      createdById: context.userId,
    })

    // The consultation fee becomes a charge as the chart opens, so the bill is
    // complete even if the patient leaves straight from the doctor's room.
    if (token.appointment && Number(token.appointment.fee) > 0) {
      await chargeForConsultation(tx, {
        organizationId: context.organizationId ?? "",
        facilityId: token.facilityId,
        patientId: token.patientId,
        encounterId: encounter.id,
        appointmentId: token.appointmentId!,
        fee: Number(token.appointment.fee),
        doctorName: token.appointment.doctorProfile?.user.name ?? "Consultation",
        createdById: context.userId,
      })
    }

    return encounter.id
  })

  revalidatePath(STATUS_PATH)
  revalidatePath("/appointments")
  if (token.appointmentId) {
    revalidatePath(`/appointments/${token.appointmentId}`)
  }
  revalidatePath(`/encounters/${encounterId}`)
  return actionOk(
    { encounterId },
    `Consultation started for token ${token.tokenNo}.`
  )
})

/** Consultation finished — closes both the token and its appointment. */
export const completeConsultation = protectedAction<{ tokenId: string }, null>(
  ["opd:consult", "opd:manage"],
  async (context, input) => {
    const token = await prisma.opdToken.findUnique({
      where: { id: input.tokenId },
      select: {
        id: true,
        tokenNo: true,
        appointmentId: true,
        doctorProfileId: true,
      },
    })
    if (!token) return actionError("Token not found.", { code: "NOT_FOUND" })

    const scope = await queueScopeError(context, token.doctorProfileId)
    if (scope) return scope

    const completedAt = new Date()

    await prisma.$transaction(async (tx) => {
      await tx.opdToken.update({
        where: { id: token.id },
        data: { status: "COMPLETED", completedAt },
      })

      if (token.appointmentId) {
        await tx.appointment.update({
          where: { id: token.appointmentId },
          data: { status: "COMPLETED", completedAt },
        })
      }

      // Close the OPD encounter opened when the consultation started.
      if (token.appointmentId) {
        const encounter = await tx.encounter.findUnique({
          where: { appointmentId: token.appointmentId },
          select: { id: true },
        })
        if (encounter) {
          await closeEncounterInTx(tx, {
            encounterId: encounter.id,
            at: completedAt,
          })
        }
      }
    })

    revalidatePath(STATUS_PATH)
    revalidatePath("/appointments")
    revalidatePath("/dashboard")
    return actionOk(null, `Token ${token.tokenNo} completed.`)
  }
)

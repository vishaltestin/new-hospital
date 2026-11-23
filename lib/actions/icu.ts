"use server"

/**
 * ICU actions — critical-care stays and the hourly flowsheet.
 *
 * The rules that matter:
 *
 *   • A critical-care stay hangs off an admission that is already open, and an
 *     admission can only be in one open stay at a time. Moving a patient between
 *     ICU beds is a bed transfer, not a second stay.
 *   • The ICU bed is a real bed: opening a stay occupies it, closing it sends the
 *     bed to CLEANING, exactly like a ward bed. The census therefore never
 *     disagrees between /ipd/wards and /icu.
 *   • Charting is append-only. Observations are never edited — a wrong entry is
 *     corrected by a new one, which is what an ICU record is expected to be.
 *   • Critical-care days are charged per night, keyed to the stay and the date, so
 *     re-running the accrual cannot bill a night twice.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import {
  endCriticalCareSchema,
  icuObservationSchema,
  startCriticalCareSchema,
} from "@/lib/validation/criticalcare"
import { gcsTotal, gcsSeverity, earlyWarningScore, needsEscalation } from "@/lib/criticalcare/rules"
import { createCharge } from "@/lib/billing/charges"
import { assignBed, markBedForCleaning } from "@/lib/ipd/beds"
import { withTx } from "@/lib/db/tx"

function revalidateIcu(input: { stayId?: string; admissionId?: string; patientId?: string }) {
  revalidatePath("/icu")
  revalidatePath("/ipd")
  revalidatePath("/ipd/wards")
  if (input.admissionId) revalidatePath(`/ipd/${input.admissionId}`)
  if (input.patientId) revalidatePath(`/patients/${input.patientId}`)
}

const DAY_MS = 86_400_000

export const startCriticalCare = protectedAction<
  unknown,
  { id: string; level: string }
>("icu:manage", async (context, input) => {
  const parsed = startCriticalCareSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const admission = await prisma.admission.findUnique({
    where: { id: data.admissionId },
    select: {
      id: true,
      admissionNo: true,
      patientId: true,
      organizationId: true,
      facilityId: true,
      status: true,
      wardId: true,
      bedId: true,
    },
  })
  if (!admission) return actionError("Admission not found.", { code: "NOT_FOUND" })
  if (admission.status !== "ADMITTED") {
    return actionError("Only a live admission can go to critical care.", { code: "CONFLICT" })
  }

  const open = await prisma.criticalCareStay.findFirst({
    where: { admissionId: admission.id, endedAt: null },
    select: { id: true, level: true },
  })
  if (open) {
    return actionError(
      `${admission.admissionNo} is already in ${open.level}. Transfer the bed instead of opening a second stay.`,
      { code: "CONFLICT" }
    )
  }

  if (data.bedId) {
    const bed = await prisma.bed.findUnique({
      where: { id: data.bedId },
      select: {
        id: true,
        status: true,
        wardId: true,
        ward: { select: { type: true, name: true } },
      },
    })
    if (!bed) return actionError("Bed not found.", { code: "NOT_FOUND" })
    if (bed.ward.type !== "ICU" && bed.ward.type !== "HDU") {
      return actionError("Critical care needs a bed in an ICU or HDU ward.", { code: "VALIDATION" })
    }
    if (bed.status !== "AVAILABLE") {
      return actionError(`Bed is ${bed.status.toLowerCase()} in ${bed.ward.name}.`, {
        code: "CONFLICT",
      })
    }
  }

  const stay = await withTx(async (tx) => {
    const created = await tx.criticalCareStay.create({
      data: {
        organizationId: admission.organizationId,
        facilityId: admission.facilityId,
        admissionId: admission.id,
        patientId: admission.patientId,
        bedId: data.bedId || null,
        level: data.level,
        reason: data.reason,
        ventilated: data.ventilated,
        dailyCharge: data.dailyCharge,
        attendingId: context.userId,
        createdById: context.userId,
      },
      select: { id: true, level: true },
    })

    if (data.bedId) {
      await assignBed(tx, {
        admissionId: admission.id,
        patientId: admission.patientId,
        bedId: data.bedId,
        assignedById: context.userId,
        reason: `Critical care — ${data.level}`,
      })
    }

    return created
  })

  revalidateIcu({ stayId: stay.id, admissionId: admission.id, patientId: admission.patientId })
  return actionOk(
    { id: stay.id, level: stay.level },
    `${admission.admissionNo} is now in ${stay.level}`
  )
})

export const chartIcuObservation = protectedAction<
  unknown,
  { id: string; gcsTotal: number | null; earlyWarningScore: number }
>("icu:manage", async (context, input) => {
  const parsed = icuObservationSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const stay = await prisma.criticalCareStay.findUnique({
    where: { id: data.stayId },
    select: { id: true, patientId: true, admissionId: true, endedAt: true, level: true },
  })
  if (!stay) return actionError("Critical-care stay not found.", { code: "NOT_FOUND" })
  if (stay.endedAt) return actionError("This stay is closed.", { code: "CONFLICT" })

  const gcs = gcsTotal(data.gcsEye, data.gcsVerbal, data.gcsMotor)
  const warning = earlyWarningScore({
    respRate: data.respRate,
    spo2: data.spo2,
    systolic: data.systolic,
    pulse: data.pulse,
    temperatureC: data.temperatureC,
    oxygen: data.fio2 ?? null,
  })

  const observation = await prisma.icuObservation.create({
    data: {
      criticalCareStayId: stay.id,
      recordedById: context.userId,
      recordedAt: new Date(),
      temperatureC: data.temperatureC ?? null,
      pulse: data.pulse ?? null,
      respRate: data.respRate ?? null,
      systolic: data.systolic ?? null,
      diastolic: data.diastolic ?? null,
      spo2: data.spo2 ?? null,
      cvp: data.cvp ?? null,
      urineOutputMl: data.urineOutputMl ?? null,
      gcsEye: data.gcsEye ?? null,
      gcsVerbal: data.gcsVerbal ?? null,
      gcsMotor: data.gcsMotor ?? null,
      gcsTotal: gcs,
      rassScore: data.rassScore ?? null,
      ventMode: data.ventMode ?? null,
      fio2: data.fio2 ?? null,
      peep: data.peep ?? null,
      tidalVolume: data.tidalVolume ?? null,
      ventRate: data.ventRate ?? null,
      glucose: data.glucose ?? null,
      painScore: data.painScore ?? null,
      notes: data.notes || null,
    },
    select: { id: true },
  })

  revalidateIcu({ stayId: stay.id, admissionId: stay.admissionId, patientId: stay.patientId })
  const severity = gcsSeverity(gcs)
  return actionOk(
    { id: observation.id, gcsTotal: gcs, earlyWarningScore: warning.score },
    needsEscalation(warning)
      ? `Charted — EWS ${warning.score}, escalate. ${severity ? `GCS ${gcs} (${severity}).` : ""}`.trim()
      : `Charted${gcs !== null ? ` — GCS ${gcs}` : ""}`
  )
})

export const endCriticalCare = protectedAction<unknown, { id: string; nights: number }>(
  "icu:manage",
  async (context, input) => {
    const parsed = endCriticalCareSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const stay = await prisma.criticalCareStay.findUnique({
      where: { id: data.stayId },
      select: {
        id: true,
        admissionId: true,
        patientId: true,
        organizationId: true,
        facilityId: true,
        bedId: true,
        level: true,
        startedAt: true,
        endedAt: true,
        dailyCharge: true,
      },
    })
    if (!stay) return actionError("Critical-care stay not found.", { code: "NOT_FOUND" })
    if (stay.endedAt) return actionError("This stay is already closed.", { code: "CONFLICT" })

    const endedAt = new Date()
    const nights = Math.max(
      1,
      Math.ceil((endedAt.getTime() - stay.startedAt.getTime()) / DAY_MS)
    )

    await withTx(async (tx) => {
      await tx.criticalCareStay.update({
        where: { id: stay.id },
        data: { endedAt },
      })

      // The ICU bed goes back to housekeeping, never straight to the next patient.
      if (stay.bedId) {
        await markBedForCleaning(tx, {
          bedId: stay.bedId,
          reason: "ICU bed released at end of stay",
          type: "TERMINAL_CLEAN",
        })
      }

      const rate = Number(stay.dailyCharge)
      if (rate > 0) {
        for (let night = 0; night < nights; night += 1) {
          const serviceDate = new Date(stay.startedAt.getTime() + night * DAY_MS)
          const key = `icu:${stay.id}:${serviceDate.toISOString().slice(0, 10)}`
          await createCharge(tx, {
            organizationId: stay.organizationId,
            facilityId: stay.facilityId,
            patientId: stay.patientId,
            admissionId: stay.admissionId,
            sourceType: "BED",
            sourceId: key,
            description: `${stay.level} bed — ${serviceDate.toISOString().slice(0, 10)}`,
            quantity: 1,
            unitPrice: rate,
            taxRate: 0,
            serviceDate,
            createdById: context.userId,
          })
        }
      }
    })

    revalidateIcu({ stayId: stay.id, admissionId: stay.admissionId, patientId: stay.patientId })
    return actionOk({ id: stay.id, nights }, `Critical-care stay closed — ${nights} night(s)`)
  }
)

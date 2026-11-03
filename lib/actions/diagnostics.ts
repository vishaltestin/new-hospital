"use server"

/**
 * Diagnostics actions — laboratory and imaging.
 *
 * Design rules that matter here:
 *
 *   • The order spine is `ClinicalOrder`. `createLabOrder` writes one order plus
 *     one `LabOrderItem` per analyte; `createRadiologyOrder` writes one order plus
 *     a `RadiologyStudy`. The chart therefore keeps showing them as ordinary orders.
 *   • Catalogue data is re-read server-side, never trusted from the client, and the
 *     test name/unit/range are snapshotted onto the item so re-pricing a test never
 *     rewrites an old report.
 *   • Result entry and verification are separate permissions (`lab:result`,
 *     `lab:verify`) and separate states, because in a real lab the person who runs
 *     the analyser is not the person who signs the report out.
 *   • A critical result raises a `CriticalAlert` in the same transaction as the
 *     result. Closing it requires a name and a note, so "the ward was told" is
 *     recorded rather than assumed.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { emitForRole, emitQuietly } from "@/lib/notifications/writer"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import { chargeForLabItems, chargeForStudy } from "@/lib/billing/charges"
import { toNumber } from "@/lib/billing/money"
import { NotFoundError } from "@/lib/errors"
import {
  alertAckSchema,
  cancelOrderSchema,
  labOrderSchema,
  labResultSchema,
  labTestSchema,
  radiologyExamSchema,
  radiologyOrderSchema,
  sampleCollectionSchema,
  saveLabResultsSchema,
  studyPerformedSchema,
  studyReportSchema,
  studyScheduleSchema,
} from "@/lib/validation/diagnostics"
import {
  interpretNumericResult,
  interpretTextResult,
  summariseLabOrder,
} from "@/lib/diagnostics/results"

function revalidateDiagnostics(input: {
  patientId?: string
  encounterId?: string | null
  orderId?: string
  studyId?: string
}) {
  if (input.encounterId) revalidatePath(`/encounters/${input.encounterId}`)
  if (input.patientId) revalidatePath(`/patients/${input.patientId}`)
  if (input.orderId) revalidatePath(`/lab/${input.orderId}`)
  if (input.studyId) revalidatePath(`/radiology/${input.studyId}`)
  revalidatePath("/lab")
  revalidatePath("/radiology")
  revalidatePath("/dashboard")
}

/**
 * Recomputes the parent order status from its items. Kept in one place so the
 * worklist badge and the chart badge can never disagree with the items.
 */
async function syncOrderStatus(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  orderId: string
) {
  const items = await tx.labOrderItem.findMany({
    where: { orderId },
    select: { status: true },
  })
  if (items.length === 0) return

  const summary = summariseLabOrder(items)
  const next = summary.allVerified
    ? "COMPLETED"
    : summary.resulted > 0 || summary.pending === 0
      ? "IN_PROGRESS"
      : items.some((item) => item.status === "COLLECTED" || item.status === "IN_PROGRESS")
        ? "IN_PROGRESS"
        : "ORDERED"

  await tx.clinicalOrder.update({
    where: { id: orderId },
    data: {
      status: next,
      startedAt:
        next === "IN_PROGRESS"
          ? { set: new Date() }
          : undefined,
      completedAt: summary.allVerified ? new Date() : null,
    },
  })
}

// ─── Laboratory: ordering ───────────────────────────────────────────────────

export const createLabOrder = protectedAction<
  unknown,
  { orderId: string; orderNo: string; sampleNo: string | null; tests: number }
>("lab:order", async (context, input) => {
  const parsed = labOrderSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  if (!context.organizationId) {
    return actionError("Your account is not attached to an organisation.", {
      code: "FORBIDDEN",
    })
  }

  const patient = await prisma.patient.findUnique({
    where: { id: data.patientId },
    select: { id: true, facilityId: true },
  })
  if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })

  const tests = await prisma.labTest.findMany({
    where: {
      organizationId: context.organizationId,
      code: { in: data.testCodes },
      isActive: true,
    },
  })
  if (tests.length === 0) {
    return actionError("None of those tests exist in the catalogue.", {
      code: "VALIDATION",
    })
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const sequence = await consumeSequence(tx, "clinical.order")
      const order = await tx.clinicalOrder.create({
        data: {
          orderNo: sequence.formatted,
          organizationId: context.organizationId!,
          facilityId: patient.facilityId ?? context.facilityId ?? "",
          patientId: patient.id,
          encounterId: data.encounterId ?? null,
          admissionId: data.admissionId ?? null,
          type: "LAB",
          priority: data.priority,
          status: "ORDERED",
          summary:
            tests.length === 1
              ? tests[0].name
              : `${tests[0].name} +${tests.length - 1} more`,
          details: data.notes || null,
          orderedById: context.userId,
        },
        select: { id: true, orderNo: true },
      })

      await tx.labOrderItem.createMany({
        data: tests.map((test) => ({
          orderId: order.id,
          labTestId: test.id,
          testCode: test.code,
          testName: test.name,
          category: test.category,
          specimen: test.specimen,
          resultKind: test.resultKind,
          unit: test.unit,
          refLow: test.refLow,
          refHigh: test.refHigh,
          refText: test.refText,
          criticalLow: test.criticalLow,
          criticalHigh: test.criticalHigh,
          status: "ORDERED",
        })),
      })

      // The sample is created up-front so the collector has a barcode to stick on
      // the tube the moment the order is placed.
      const sampleSequence = await consumeSequence(tx, "lab.sample")
      const sample = await tx.labSample.create({
        data: {
          sampleNo: sampleSequence.formatted,
          orderId: order.id,
          patientId: patient.id,
          specimen: tests[0].specimen,
          status: "PENDING",
        },
        select: { id: true, sampleNo: true },
      })

      await tx.labOrderItem.updateMany({
        where: { orderId: order.id },
        data: { sampleId: sample.id, status: "ORDERED" },
      })

      // Billing: the tests are chargeable the moment they are ordered, so the
      // counter never has to reconstruct what was done from the lab worklists.
      const priceByCode = new Map(tests.map((test) => [test.code, toNumber(test.price)]))
      const items = await tx.labOrderItem.findMany({
        where: { orderId: order.id },
        select: { id: true, testName: true, testCode: true },
      })
      await chargeForLabItems(tx, {
        organizationId: context.organizationId!,
        facilityId: patient.facilityId ?? context.facilityId ?? "",
        patientId: patient.id,
        encounterId: data.encounterId ?? null,
        admissionId: data.admissionId ?? null,
        createdById: context.userId,
        items: items.map((item) => ({
          id: item.id,
          testName: item.testName,
          price: priceByCode.get(item.testCode) ?? 0,
          gstRate: 0,
        })),
      })

      return { order, sampleNo: sample.sampleNo, tests: tests.length }
    })

    revalidateDiagnostics({
      patientId: patient.id,
      encounterId: data.encounterId,
      orderId: created.order.id,
    })

    return actionOk(
      {
        orderId: created.order.id,
        orderNo: created.order.orderNo,
        sampleNo: created.sampleNo,
        tests: created.tests,
      },
      `Lab order ${created.order.orderNo} placed · sample ${created.sampleNo}.`
    )
  } catch (error) {
    if (error instanceof NotFoundError) {
      return actionError(
        "The lab.sample or clinical.order sequence is missing. Run the seed.",
        { code: "CONFLICT" }
      )
    }
    throw error
  }
})

// ─── Laboratory: specimen ───────────────────────────────────────────────────

export const collectSample = protectedAction<
  unknown,
  { sampleNo: string; orderId: string }
>("lab:collect", async (context, input) => {
  const parsed = sampleCollectionSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const { orderId, container, collectedAtISO, rejectionReason } = parsed.data

  const order = await prisma.clinicalOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      patientId: true,
      encounterId: true,
      type: true,
      sample: { select: { id: true, sampleNo: true, status: true } },
    },
  })
  if (!order) return actionError("Order not found.", { code: "NOT_FOUND" })
  if (order.type !== "LAB" || !order.sample) {
    return actionError("This order has no lab sample.", { code: "VALIDATION" })
  }
  if (order.sample.status === "RECEIVED") {
    return actionError("The sample has already been received in the lab.", {
      code: "CONFLICT",
    })
  }

  const collectedAt = collectedAtISO ? new Date(collectedAtISO) : new Date()
  const rejected = Boolean(rejectionReason && rejectionReason.trim().length > 0)

  await prisma.$transaction(async (tx) => {
    await tx.labSample.update({
      where: { id: order.sample!.id },
      data: rejected
        ? {
            status: "REJECTED",
            container: container ?? null,
            rejectionReason: rejectionReason!.trim(),
            collectedAt,
            collectedById: context.userId,
          }
        : {
            status: "RECEIVED",
            container: container ?? null,
            collectedAt,
            collectedById: context.userId,
            receivedAt: collectedAt,
            receivedById: context.userId,
          },
    })

    if (!rejected) {
      await tx.labOrderItem.updateMany({
        where: { orderId: order.id, status: "ORDERED" },
        data: { status: "COLLECTED" },
      })
    }
  })

  revalidateDiagnostics({
    patientId: order.patientId,
    encounterId: order.encounterId,
    orderId: order.id,
  })

  return actionOk(
    { sampleNo: order.sample.sampleNo, orderId: order.id },
    rejected
      ? `Sample ${order.sample.sampleNo} rejected — the ward must recollect.`
      : `Sample ${order.sample.sampleNo} collected and received.`
  )
})

// ─── Laboratory: results ────────────────────────────────────────────────────

export const saveLabResult = protectedAction<
  unknown,
  { saved: number; orderId: string }
>("lab:result", async (context, input) => {
  const parsed = labResultSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const { itemId, value, valueText, remarks } = parsed.data

  const item = await prisma.labOrderItem.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      orderId: true,
      testName: true,
      resultKind: true,
      unit: true,
      refLow: true,
      refHigh: true,
      criticalLow: true,
      criticalHigh: true,
      status: true,
      sample: { select: { status: true, sampleNo: true } },
      order: {
        select: {
          patientId: true,
          encounterId: true,
          organizationId: true,
          facilityId: true,
          orderNo: true,
          priority: true,
          orderedById: true,
        },
      },
    },
  })
  if (!item) return actionError("Test not found on this order.", { code: "NOT_FOUND" })
  if (item.status === "VERIFIED") {
    return actionError("This result is verified and locked.", { code: "CONFLICT" })
  }
  if (item.sample && item.sample.status === "PENDING") {
    return actionError("Collect the sample before entering results.", {
      code: "CONFLICT",
    })
  }

  const numeric = item.resultKind === "NUMERIC"
  const bounds = {
    refLow: item.refLow == null ? null : Number(item.refLow),
    refHigh: item.refHigh == null ? null : Number(item.refHigh),
    criticalLow: item.criticalLow == null ? null : Number(item.criticalLow),
    criticalHigh: item.criticalHigh == null ? null : Number(item.criticalHigh),
  }

  let flag: "NORMAL" | "LOW" | "HIGH" | "CRITICAL_LOW" | "CRITICAL_HIGH" | "ABNORMAL" | null =
    null
  let isCritical = false
  let reason: string | undefined

  if (numeric) {
    if (value == null) {
      return actionError("Enter a numeric result for this test.", { code: "VALIDATION" })
    }
    const interpreted = interpretNumericResult(value, bounds)
    flag = interpreted.flag
    isCritical = interpreted.isCritical
    reason = interpreted.message
  } else {
    const text = (valueText ?? "").trim()
    if (text === "") {
      return actionError("Enter a result for this test.", { code: "VALIDATION" })
    }
    const interpreted = interpretTextResult(text)
    flag = interpreted.flag
  }

  await prisma.$transaction(async (tx) => {
    await tx.labOrderItem.update({
      where: { id: item.id },
      data: {
        value: numeric ? value : null,
        valueText: numeric ? null : (valueText ?? "").trim(),
        flag,
        remarks: remarks || null,
        status: "RESULTED",
        resultedAt: new Date(),
        resultedById: context.userId,
      },
    })

    if (isCritical) {
      const existing = await tx.criticalAlert.findFirst({
        where: { labItemId: item.id, status: { in: ["OPEN", "ACKNOWLEDGED"] } },
        select: { id: true },
      })
      if (!existing) {
        await tx.criticalAlert.create({
          data: {
            organizationId: item.order.organizationId,
            facilityId: item.order.facilityId,
            patientId: item.order.patientId,
            orderId: item.orderId,
            labItemId: item.id,
            message: `${item.testName} ${
              numeric ? `${value} ${item.unit ?? ""}`.trim() : (valueText ?? "").trim()
            } is ${reason ?? "critically abnormal"} — order ${item.order.orderNo}${
              item.order.priority === "STAT" ? " (STAT)" : ""
            }.`,
            status: "OPEN",
          },
        })
      }
    }

    await syncOrderStatus(tx, item.orderId)
  })

  // A critical value is the one result nobody may miss: it goes to the clinician
  // who ordered it and to the ward, as a bell that does not disappear by itself.
  if (isCritical) {
    const alertTitle = `Critical result — ${item.testName}`
    const alertBody = `Order ${item.order.orderNo}${
      item.order.priority === "STAT" ? " (STAT)" : ""
    }: ${item.testName} is ${reason ?? "critically abnormal"}. Acknowledge it on the patient chart.`

    if (item.order.orderedById) {
      await emitQuietly({
        organizationId: item.order.organizationId,
        facilityId: item.order.facilityId,
        userId: item.order.orderedById,
        type: "ALERT",
        title: alertTitle,
        body: alertBody,
        link: `/lab/${item.orderId}`,
        entity: "ClinicalOrder",
        entityId: item.orderId,
        createdById: context.userId,
      })
    }
    await emitForRole({
      roleSlug: "nurse",
      organizationId: item.order.organizationId,
      facilityId: item.order.facilityId,
      type: "ALERT",
      title: alertTitle,
      body: alertBody,
      link: `/lab/${item.orderId}`,
      entity: "ClinicalOrder",
      entityId: item.orderId,
      createdById: context.userId,
    })
  }

  revalidateDiagnostics({
    patientId: item.order.patientId,
    encounterId: item.order.encounterId,
    orderId: item.orderId,
  })

  return actionOk(
    { saved: 1, orderId: item.orderId },
    isCritical
      ? `${item.testName} saved as a critical result — the alert is open.`
      : `${item.testName} result saved.`
  )
})

/**
 * Verifies every resulted item on the order (or a subset) and releases it.
 * Verification is what makes a result visible as final on the chart.
 */
export const verifyLabResults = protectedAction<
  unknown,
  { verified: number; orderId: string }
>("lab:verify", async (context, input) => {
  const parsed = saveLabResultsSchema.safeParse({ ...(input as object), submit: true })
  if (!parsed.success) return fromZodError(parsed.error)
  const { orderId } = parsed.data
  const itemIds = parsed.data.results.map((result) => result.itemId)

  const order = await prisma.clinicalOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      patientId: true,
      encounterId: true,
      status: true,
      labItems: {
        where: itemIds.length > 0 ? { id: { in: itemIds } } : {},
        select: { id: true, status: true, testName: true },
      },
    },
  })
  if (!order) return actionError("Order not found.", { code: "NOT_FOUND" })

  const verifiable = order.labItems.filter((item) => item.status === "RESULTED")
  if (verifiable.length === 0) {
    return actionError("Enter the results before verifying this order.", {
      code: "VALIDATION",
    })
  }

  await prisma.$transaction(async (tx) => {
    await tx.labOrderItem.updateMany({
      where: { id: { in: verifiable.map((item) => item.id) } },
      data: { status: "VERIFIED", verifiedAt: new Date(), verifiedById: context.userId },
    })
    await syncOrderStatus(tx, order.id)
  })

  revalidateDiagnostics({
    patientId: order.patientId,
    encounterId: order.encounterId,
    orderId: order.id,
  })

  return actionOk(
    { verified: verifiable.length, orderId: order.id },
    `${verifiable.length} result${verifiable.length === 1 ? "" : "s"} verified and released to the chart.`
  )
})

export const cancelDiagnosticOrder = protectedAction<
  unknown,
  { orderId: string }
>("lab:order", async (context, input) => {
  const parsed = cancelOrderSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const order = await prisma.clinicalOrder.findUnique({
    where: { id: parsed.data.orderId },
    select: {
      id: true,
      patientId: true,
      encounterId: true,
      status: true,
      labItems: { select: { status: true } },
      study: { select: { id: true, status: true } },
    },
  })
  if (!order) return actionError("Order not found.", { code: "NOT_FOUND" })
  if (order.status === "COMPLETED") {
    return actionError("A completed order cannot be cancelled.", { code: "CONFLICT" })
  }
  if (order.labItems.some((item) => item.status === "VERIFIED") || order.study?.status === "VERIFIED") {
    return actionError("Verified work cannot be cancelled — raise an amendment.", {
      code: "CONFLICT",
    })
  }

  await prisma.$transaction(async (tx) => {
    await tx.labOrderItem.updateMany({
      where: { orderId: order.id, status: { not: "VERIFIED" } },
      data: { status: "CANCELLED" },
    })
    if (order.study) {
      await tx.radiologyStudy.update({
        where: { id: order.study.id },
        data: { status: "CANCELLED" },
      })
    }
    await tx.clinicalOrder.update({
      where: { id: order.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelReason: parsed.data.reason,
      },
    })
  })

  revalidateDiagnostics({
    patientId: order.patientId,
    encounterId: order.encounterId,
    orderId: order.id,
    studyId: order.study?.id,
  })

  return actionOk({ orderId: order.id }, "Order cancelled.")
})

// ─── Imaging ────────────────────────────────────────────────────────────────

export const createRadiologyOrder = protectedAction<
  unknown,
  { orderId: string; orderNo: string; studyId: string; exams: number }
>("radiology:order", async (context, input) => {
  const parsed = radiologyOrderSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  if (!context.organizationId) {
    return actionError("Your account is not attached to an organisation.", {
      code: "FORBIDDEN",
    })
  }

  const patient = await prisma.patient.findUnique({
    where: { id: data.patientId },
    select: { id: true, facilityId: true },
  })
  if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })

  const exams = await prisma.radiologyExam.findMany({
    where: {
      organizationId: context.organizationId,
      code: { in: data.examCodes },
      isActive: true,
    },
  })
  if (exams.length === 0) {
    return actionError("None of those studies exist in the catalogue.", {
      code: "VALIDATION",
    })
  }

  const created = await prisma.$transaction(async (tx) => {
    const sequence = await consumeSequence(tx, "clinical.order")
    const exam = exams[0]
    const order = await tx.clinicalOrder.create({
      data: {
        orderNo: sequence.formatted,
        organizationId: context.organizationId!,
        facilityId: patient.facilityId ?? context.facilityId ?? "",
        patientId: patient.id,
        encounterId: data.encounterId ?? null,
        admissionId: data.admissionId ?? null,
        type: "RADIOLOGY",
        priority: data.priority,
        status: "ORDERED",
        summary: exam.name,
        details: data.clinicalNotes || null,
        orderedById: context.userId,
      },
      select: { id: true, orderNo: true },
    })

    const study = await tx.radiologyStudy.create({
      data: {
        orderId: order.id,
        examId: exam.id,
        examCode: exam.code,
        examName: exam.name,
        modality: exam.modality,
        bodyPart: exam.bodyPart,
        clinicalNotes: data.clinicalNotes || null,
        status: "REQUESTED",
      },
      select: { id: true },
    })

    await chargeForStudy(tx, {
      organizationId: context.organizationId!,
      facilityId: patient.facilityId ?? context.facilityId ?? "",
      patientId: patient.id,
      encounterId: data.encounterId ?? null,
      admissionId: data.admissionId ?? null,
      createdById: context.userId,
      studyId: study.id,
      examName: exam.name,
      price: toNumber(exam.price),
      gstRate: 0,
    })

    return { order, studyId: study.id, exams: exams.length }
  })

  revalidateDiagnostics({
    patientId: patient.id,
    encounterId: data.encounterId,
    orderId: created.order.id,
    studyId: created.studyId,
  })

  return actionOk(
    {
      orderId: created.order.id,
      orderNo: created.order.orderNo,
      studyId: created.studyId,
      exams: created.exams,
    },
    `Imaging request ${created.order.orderNo} raised.`
  )
})

export const scheduleStudy = protectedAction<
  unknown,
  { studyId: string }
>("radiology:perform", async (context, input) => {
  const parsed = studyScheduleSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const study = await prisma.radiologyStudy.findUnique({
    where: { id: parsed.data.studyId },
    select: {
      id: true,
      status: true,
      order: { select: { patientId: true, encounterId: true, id: true } },
    },
  })
  if (!study) return actionError("Study not found.", { code: "NOT_FOUND" })
  if (study.status !== "REQUESTED" && study.status !== "SCHEDULED") {
    return actionError("This study can no longer be scheduled.", { code: "CONFLICT" })
  }

  await prisma.radiologyStudy.update({
    where: { id: study.id },
    data: {
      status: "SCHEDULED",
      scheduledFor: new Date(parsed.data.scheduledForISO),
    },
  })

  revalidateDiagnostics({
    patientId: study.order.patientId,
    encounterId: study.order.encounterId,
    studyId: study.id,
    orderId: study.order.id,
  })
  return actionOk({ studyId: study.id }, "Study scheduled.")
})

export const markStudyPerformed = protectedAction<
  unknown,
  { studyId: string }
>("radiology:perform", async (context, input) => {
  const parsed = studyPerformedSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const study = await prisma.radiologyStudy.findUnique({
    where: { id: parsed.data.studyId },
    select: {
      id: true,
      status: true,
      order: { select: { id: true, patientId: true, encounterId: true } },
    },
  })
  if (!study) return actionError("Study not found.", { code: "NOT_FOUND" })
  if (study.status !== "REQUESTED" && study.status !== "SCHEDULED") {
    return actionError("Only a scheduled study can be performed.", { code: "CONFLICT" })
  }

  await prisma.$transaction(async (tx) => {
    await tx.radiologyStudy.update({
      where: { id: study.id },
      data: {
        status: "PERFORMED",
        performedAt: new Date(),
        performedById: context.userId,
        contrastUsed: parsed.data.contrastUsed,
        doseMgy: parsed.data.doseMgy,
      },
    })
    await tx.clinicalOrder.update({
      where: { id: study.order.id },
      data: { status: "IN_PROGRESS", startedAt: new Date() },
    })
  })

  revalidateDiagnostics({
    patientId: study.order.patientId,
    encounterId: study.order.encounterId,
    studyId: study.id,
    orderId: study.order.id,
  })
  return actionOk({ studyId: study.id }, "Study performed — ready for reporting.")
})

export const saveRadiologyReport = protectedAction<
  unknown,
  { studyId: string }
>("radiology:report", async (context, input) => {
  const parsed = studyReportSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const study = await prisma.radiologyStudy.findUnique({
    where: { id: data.studyId },
    select: {
      id: true,
      status: true,
      examName: true,
      order: {
        select: {
          id: true,
          patientId: true,
          encounterId: true,
          orderNo: true,
          organizationId: true,
          facilityId: true,
        },
      },
    },
  })
  if (!study) return actionError("Study not found.", { code: "NOT_FOUND" })
  if (study.status === "VERIFIED") {
    return actionError("This report is signed and locked.", { code: "CONFLICT" })
  }
  if (study.status === "REQUESTED" || study.status === "SCHEDULED") {
    return actionError("Perform the study before writing the report.", { code: "CONFLICT" })
  }

  const signing = data.sign

  await prisma.$transaction(async (tx) => {
    await tx.radiologyStudy.update({
      where: { id: study.id },
      data: {
        findings: data.findings,
        impression: data.impression,
        recommendation: data.recommendation || null,
        isCritical: data.isCritical,
        status: signing ? "VERIFIED" : "REPORTED",
        reportedAt: new Date(),
        reportedById: context.userId,
        verifiedAt: signing ? new Date() : null,
      },
    })

    await tx.clinicalOrder.update({
      where: { id: study.order.id },
      data: {
        status: signing ? "COMPLETED" : "IN_PROGRESS",
        completedAt: signing ? new Date() : null,
      },
    })

    if (data.isCritical) {
      const existing = await tx.criticalAlert.findFirst({
        where: { studyId: study.id, status: { in: ["OPEN", "ACKNOWLEDGED"] } },
        select: { id: true },
      })
      if (!existing) {
        await tx.criticalAlert.create({
          data: {
            organizationId: study.order.organizationId,
            facilityId: study.order.facilityId,
            patientId: study.order.patientId,
            orderId: study.order.id,
            studyId: study.id,
            message: `${study.examName}: ${data.impression}`,
            status: "OPEN",
          },
        })
      }
    }
  })

  revalidateDiagnostics({
    patientId: study.order.patientId,
    encounterId: study.order.encounterId,
    studyId: study.id,
    orderId: study.order.id,
  })

  return actionOk(
    { studyId: study.id },
    signing ? "Report signed and released to the chart." : "Report saved as a draft."
  )
})

// ─── Critical alerts ────────────────────────────────────────────────────────

export const acknowledgeCriticalAlert = protectedAction<
  unknown,
  { alertId: string }
>("emr:read", async (context, input) => {
  const parsed = alertAckSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const alert = await prisma.criticalAlert.findUnique({
    where: { id: parsed.data.alertId },
    select: { id: true, status: true, patientId: true },
  })
  if (!alert) return actionError("Alert not found.", { code: "NOT_FOUND" })
  if (alert.status === "CLOSED") {
    return actionError("This alert is already closed.", { code: "CONFLICT" })
  }

  await prisma.criticalAlert.update({
    where: { id: alert.id },
    data: {
      status: "CLOSED",
      acknowledgedAt: new Date(),
      acknowledgedById: context.userId,
      acknowledgement: parsed.data.acknowledgement,
      closedAt: new Date(),
    },
  })

  revalidatePath("/dashboard")
  revalidatePath("/lab")
  revalidatePath("/radiology")
  revalidatePath(`/patients/${alert.patientId}`)

  return actionOk({ alertId: alert.id }, "Critical result acknowledged.")
})

// ─── Catalogue administration ───────────────────────────────────────────────

export const upsertLabTest = protectedAction<unknown, { id: string }>(
  "lab:verify",
  async (context, input) => {
    const parsed = labTestSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId) {
      return actionError("Your account is not attached to an organisation.", {
        code: "FORBIDDEN",
      })
    }

    const test = await prisma.labTest.upsert({
      where: {
        organizationId_code: {
          organizationId: context.organizationId,
          code: data.code,
        },
      },
      update: {
        name: data.name,
        category: data.category,
        specimen: data.specimen,
        resultKind: data.resultKind,
        unit: data.unit || null,
        refLow: data.refLow,
        refHigh: data.refHigh,
        refText: data.refText || null,
        criticalLow: data.criticalLow,
        criticalHigh: data.criticalHigh,
        price: data.price,
        tatHours: data.tatHours,
        isActive: data.isActive,
      },
      create: {
        organizationId: context.organizationId,
        code: data.code,
        name: data.name,
        category: data.category,
        specimen: data.specimen,
        resultKind: data.resultKind,
        unit: data.unit || null,
        refLow: data.refLow,
        refHigh: data.refHigh,
        refText: data.refText || null,
        criticalLow: data.criticalLow,
        criticalHigh: data.criticalHigh,
        price: data.price,
        tatHours: data.tatHours,
        isActive: data.isActive,
      },
      select: { id: true },
    })

    revalidatePath("/lab/catalog")
    revalidatePath("/lab")
    return actionOk(test, "Test saved.")
  }
)

export const upsertRadiologyExam = protectedAction<unknown, { id: string }>(
  "radiology:report",
  async (context, input) => {
    const parsed = radiologyExamSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId) {
      return actionError("Your account is not attached to an organisation.", {
        code: "FORBIDDEN",
      })
    }

    const exam = await prisma.radiologyExam.upsert({
      where: {
        organizationId_code: {
          organizationId: context.organizationId,
          code: data.code,
        },
      },
      update: {
        name: data.name,
        modality: data.modality,
        bodyPart: data.bodyPart || null,
        preparation: data.preparation || null,
        price: data.price,
        tatHours: data.tatHours,
        isActive: data.isActive,
      },
      create: {
        organizationId: context.organizationId,
        code: data.code,
        name: data.name,
        modality: data.modality,
        bodyPart: data.bodyPart || null,
        preparation: data.preparation || null,
        price: data.price,
        tatHours: data.tatHours,
        isActive: data.isActive,
      },
      select: { id: true },
    })

    revalidatePath("/radiology/catalog")
    revalidatePath("/radiology")
    return actionOk(exam, "Study saved.")
  }
)

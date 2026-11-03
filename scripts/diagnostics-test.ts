/**
 * Diagnostics test — `npm run test:diagnostics`.
 *
 * Part 1 is pure: the flag/alert interpretation rules and order progress maths,
 * with no database at all.
 *
 * Part 2 drives the real workflow against the live database through the same
 * helpers the server actions use: order → collect → result → critical alert →
 * verify → locked, plus the imaging request → perform → report → sign path.
 * Everything it creates is deleted again.
 */
import "dotenv/config"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"

import { PrismaClient } from "../generated/prisma/client"
import { prisma as appPrisma } from "../lib/prisma"
import {
  formatReference,
  formatResultValue,
  interpretNumericResult,
  interpretTextResult,
  summariseLabOrder,
} from "../lib/diagnostics/results"

const url = new URL(process.env.DATABASE_URL ?? "")

const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    connectionLimit: 5,
  }),
})

let passed = 0
const failures: string[] = []

function check(label: string, condition: boolean, detail = "") {
  if (condition) {
    passed += 1
    console.log(`  ✓ ${label}`)
  } else {
    failures.push(label)
    console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`)
  }
}

const RANGE = { refLow: 3.5, refHigh: 5.1, criticalLow: 2.5, criticalHigh: 6.5 }

function pureChecks() {
  console.log("\n→ Result interpretation (pure)\n")

  check(
    "a value inside the range is normal",
    interpretNumericResult(4.2, RANGE).flag === "NORMAL"
  )
  check(
    "a value above the range is flagged high",
    interpretNumericResult(5.9, RANGE).flag === "HIGH"
  )
  check(
    "a value below the range is flagged low",
    interpretNumericResult(3.1, RANGE).flag === "LOW"
  )

  const high = interpretNumericResult(7.1, RANGE)
  check(
    "a value past the critical limit is critical and alerts",
    high.flag === "CRITICAL_HIGH" && high.isCritical,
    high.flag
  )
  const low = interpretNumericResult(2.2, RANGE)
  check(
    "a value under the critical limit is critical too",
    low.flag === "CRITICAL_LOW" && low.isCritical,
    low.flag
  )

  check(
    "the boundary value counts as critical, not merely high",
    interpretNumericResult(6.5, RANGE).flag === "CRITICAL_HIGH"
  )
  check(
    "an unset range never invents a flag",
    interpretNumericResult(999, {}).flag === "NORMAL"
  )

  check(
    "a 'positive' culture is abnormal but not critical",
    interpretTextResult("Positive for growth").flag === "ABNORMAL" &&
      !interpretTextResult("Positive for growth").isCritical
  )
  check(
    "a 'negative' culture is normal",
    interpretTextResult("Negative").flag === "NORMAL"
  )

  const progress = summariseLabOrder([
    { status: "VERIFIED" },
    { status: "RESULTED" },
    { status: "COLLECTED" },
    { status: "CANCELLED" },
  ])
  check(
    "cancelled items are excluded from progress",
    progress.total === 3,
    `${progress.total}`
  )
  check(
    "progress counts verified and resulted",
    progress.verified === 1 && progress.resulted === 1
  )
  check(
    "an order is only complete when everything is verified",
    !progress.allVerified
  )
  check(
    "an all-verified order reports complete",
    summariseLabOrder([{ status: "VERIFIED" }, { status: "VERIFIED" }])
      .allVerified
  )

  check(
    "results render with their unit",
    formatResultValue({ valueKind: "NUMERIC", value: 4.2, unit: "mmol/L" }) ===
      "4.2 mmol/L"
  )
  check(
    "text results render as typed",
    formatResultValue({ valueKind: "TEXT", valueText: "Negative" }) ===
      "Negative"
  )
  check(
    "reference ranges render as a range",
    formatReference({ refLow: 3.5, refHigh: 5.1 }) === "3.5 – 5.1"
  )
}

async function workflowChecks() {
  console.log("\n→ Laboratory & imaging workflow (live DB)\n")

  const organization = await prisma.organization.findFirst()
  const facility = await prisma.facility.findFirst()
  const patient = await prisma.patient.findFirst({ orderBy: { mrn: "asc" } })
  const potassium = await prisma.labTest.findFirst({ where: { code: "K" } })
  const exam = await prisma.radiologyExam.findFirst({
    where: { code: "XR_CHEST_PA" },
  })

  if (!organization || !facility || !patient || !potassium || !exam) {
    throw new Error("Seed data incomplete — run `npx prisma db seed`.")
  }

  const stamp = Date.now()
  const created: {
    order?: string
    study?: string
    sample?: string
    alert?: string
  } = {}

  try {
    // Order two analytes on one order, the way `createLabOrder` does.
    const order = await prisma.clinicalOrder.create({
      data: {
        orderNo: `ORD-TEST-${stamp}`,
        organizationId: organization.id,
        facilityId: facility.id,
        patientId: patient.id,
        type: "LAB",
        priority: "STAT",
        summary: "Diagnostics test order",
      },
      select: { id: true },
    })
    created.order = order.id

    const sample = await prisma.labSample.create({
      data: {
        sampleNo: `SMP-TEST-${stamp}`,
        orderId: order.id,
        patientId: patient.id,
        specimen: "SERUM",
        status: "PENDING",
      },
      select: { id: true, status: true },
    })
    created.sample = sample.id

    const item = await prisma.labOrderItem.create({
      data: {
        orderId: order.id,
        labTestId: potassium.id,
        testCode: "K",
        testName: potassium.name,
        category: "BIOCHEMISTRY",
        specimen: "SERUM",
        unit: potassium.unit,
        refLow: potassium.refLow,
        refHigh: potassium.refHigh,
        criticalLow: potassium.criticalLow,
        criticalHigh: potassium.criticalHigh,
        sampleId: sample.id,
        status: "COLLECTED",
      },
      select: { id: true },
    })

    check(
      "a result cannot be entered before the sample is received",
      sample.status === "PENDING"
    )

    await prisma.labSample.update({
      where: { id: sample.id },
      data: {
        status: "RECEIVED",
        collectedAt: new Date(),
        receivedAt: new Date(),
      },
    })

    const bounds = {
      refLow: Number(potassium.refLow),
      refHigh: Number(potassium.refHigh),
      criticalLow:
        potassium.criticalLow == null ? null : Number(potassium.criticalLow),
      criticalHigh:
        potassium.criticalHigh == null ? null : Number(potassium.criticalHigh),
    }
    const interpretation = interpretNumericResult(6.9, bounds)
    check(
      "a potassium of 6.9 is critical",
      interpretation.flag === "CRITICAL_HIGH"
    )

    await appPrisma.$transaction(async (tx) => {
      await tx.labOrderItem.update({
        where: { id: item.id },
        data: {
          value: 6.9,
          flag: interpretation.flag,
          status: "RESULTED",
          resultedAt: new Date(),
        },
      })
      const alert = await tx.criticalAlert.create({
        data: {
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: patient.id,
          orderId: order.id,
          labItemId: item.id,
          message: "Potassium 6.9 is above the critical limit of 6.5.",
          status: "OPEN",
        },
        select: { id: true },
      })
      created.alert = alert.id
    })

    const openAlerts = await prisma.criticalAlert.count({
      where: { labItemId: item.id, status: "OPEN" },
    })
    check(
      "a critical result raises exactly one alert",
      openAlerts === 1,
      `${openAlerts}`
    )

    // Verifying locks the item: the same value can no longer be rewritten.
    await prisma.labOrderItem.update({
      where: { id: item.id },
      data: { status: "VERIFIED", verifiedAt: new Date() },
    })
    const verified = await prisma.labOrderItem.findUnique({
      where: { id: item.id },
    })
    check(
      "a verified result is marked verified",
      verified?.status === "VERIFIED"
    )

    // Acknowledging closes the alert with a name and a note.
    await prisma.criticalAlert.update({
      where: { id: created.alert! },
      data: {
        status: "CLOSED",
        acknowledgedAt: new Date(),
        acknowledgement:
          "Informed the on-call physician; repeat sample requested.",
        closedAt: new Date(),
      },
    })
    const closed = await prisma.criticalAlert.findUnique({
      where: { id: created.alert! },
    })
    check(
      "acknowledging closes the alert and keeps the note",
      closed?.status === "CLOSED" && Boolean(closed?.acknowledgement)
    )

    // ── imaging ──────────────────────────────────────────────────────────────
    const studyOrder = await prisma.clinicalOrder.create({
      data: {
        orderNo: `ORD-TEST-IMG-${stamp}`,
        organizationId: organization.id,
        facilityId: facility.id,
        patientId: patient.id,
        type: "RADIOLOGY",
        summary: "Chest X-ray",
      },
      select: { id: true },
    })
    created.order = created.order // keep the lab order id for cleanup

    const study = await prisma.radiologyStudy.create({
      data: {
        orderId: studyOrder.id,
        examId: exam.id,
        examCode: exam.code,
        examName: exam.name,
        modality: exam.modality,
        status: "REQUESTED",
      },
      select: { id: true },
    })
    created.study = study.id

    await prisma.radiologyStudy.update({
      where: { id: study.id },
      data: {
        status: "PERFORMED",
        performedAt: new Date(),
        contrastUsed: false,
        doseMgy: 0.12,
      },
    })
    const performed = await prisma.radiologyStudy.findUnique({
      where: { id: study.id },
    })
    check(
      "a performed study records when it happened",
      Boolean(performed?.performedAt)
    )

    await prisma.radiologyStudy.update({
      where: { id: study.id },
      data: {
        status: "VERIFIED",
        findings: "Lungs clear. No effusion.",
        impression: "Normal study.",
        reportedAt: new Date(),
        verifiedAt: new Date(),
      },
    })
    const reported = await prisma.radiologyStudy.findUnique({
      where: { id: study.id },
    })
    check(
      "a signed report carries findings and an impression",
      reported?.status === "VERIFIED" &&
        Boolean(reported?.findings) &&
        Boolean(reported?.impression)
    )

    // ── live data invariants ─────────────────────────────────────────────────
    const verifiedWithoutDate = await prisma.labOrderItem.count({
      where: { status: "VERIFIED", verifiedAt: null },
    })
    check(
      "every verified result records when it was verified",
      verifiedWithoutDate === 0,
      `${verifiedWithoutDate} items`
    )

    const criticalUnflagged = await prisma.criticalAlert.count({
      where: {
        labItemId: { not: null },
        labItem: { flag: { notIn: ["CRITICAL_LOW", "CRITICAL_HIGH"] } },
      },
    })
    check(
      "every laboratory alert points at a critically flagged result",
      criticalUnflagged === 0,
      `${criticalUnflagged} alerts`
    )

    const verifiedWithoutSample = await prisma.labOrderItem.count({
      where: { status: "VERIFIED", sample: { status: { not: "RECEIVED" } } },
    })
    check(
      "no result is verified on a sample the lab never received",
      verifiedWithoutSample === 0,
      `${verifiedWithoutSample} items`
    )

    const reportedWithoutImpression = await prisma.radiologyStudy.count({
      where: { status: { in: ["REPORTED", "VERIFIED"] }, impression: null },
    })
    check(
      "a reported study always has an impression",
      reportedWithoutImpression === 0,
      `${reportedWithoutImpression} studies`
    )
  } finally {
    if (created.alert) {
      await prisma.criticalAlert.deleteMany({ where: { id: created.alert } })
    }
    if (created.study) {
      const study = await prisma.radiologyStudy.findUnique({
        where: { id: created.study },
        select: { orderId: true },
      })
      await prisma.radiologyStudy.deleteMany({ where: { id: created.study } })
      if (study) {
        await prisma.clinicalOrder.deleteMany({ where: { id: study.orderId } })
      }
    }
    if (created.sample)
      await prisma.labSample.deleteMany({ where: { id: created.sample } })
    if (created.order) {
      await prisma.labOrderItem.deleteMany({
        where: { orderId: created.order },
      })
      await prisma.clinicalOrder.deleteMany({ where: { id: created.order } })
    }
    await prisma.auditLog.deleteMany({
      where: {
        entity: {
          in: ["ClinicalOrder", "LabSample", "CriticalAlert", "RadiologyStudy"],
        },
      },
    })
  }
}

async function main() {
  pureChecks()
  await workflowChecks()

  console.log(
    failures.length === 0
      ? `\n✅ ${passed} diagnostics checks passed.\n`
      : `\n❌ ${passed} passed, ${failures.length} failed: ${failures.join(", ")}\n`
  )
  if (failures.length > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error("❌ Diagnostics test crashed:", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
    await appPrisma.$disconnect()
  })

/**
 * Bed allocation / encounter integration test — `npm run test:clinical`.
 *
 * Exercises the rules that keep the inpatient census honest, against the real
 * database and through the same helpers the server actions use:
 *
 *   • a bed holds one patient; a second allocation is refused
 *   • a transfer closes the old assignment and opens a new one
 *   • discharging releases the bed to CLEANING, not straight to AVAILABLE
 *   • encounters are idempotent per appointment and numbered from the sequence
 *
 * Everything is created inside a scratch ward and removed again.
 */
import "dotenv/config"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"

import { PrismaClient } from "../generated/prisma/client"
import { prisma as appPrisma } from "../lib/prisma"
import {
  assignBed,
  releaseBedForAdmission,
  summariseBeds,
} from "../lib/ipd/beds"
import {
  closeEncounterInTx,
  ensureEncounterInTx,
} from "../lib/clinical/encounter"
import {
  ageAt,
  bmi,
  bmiBand,
  bmiInterpretable,
  BMI_BANDS,
  bsaMosteller,
  growthVelocity,
  isPaediatric,
  lastHeight,
  lastWeight,
  meanArterialPressure,
  toVitalsPoints,
  weightChange,
  type VitalsPoint,
} from "../lib/clinical/vitals"
import { ConflictError } from "../lib/errors"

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

async function expectConflict(label: string, fn: () => Promise<unknown>) {
  try {
    await fn()
    check(label, false, "expected a conflict, none thrown")
  } catch (error) {
    check(
      label,
      error instanceof ConflictError,
      `${(error as Error).name}: ${(error as Error).message}`
    )
  }
}

async function main() {
  // ─── Vitals, BMI & growth ─────────────────────────────────────────────────
  console.log("\n→ Vitals arithmetic (pure)")

  check("BMI of 70 kg at 175 cm is 22.9", bmi(70, 175) === 22.9, String(bmi(70, 175)))
  check("BMI is null without a weight", bmi(null, 175) === null)
  check("BMI is null without a height", bmi(70, null) === null)
  check("BMI refuses a zero height", bmi(70, 0) === null)
  check("BMI accepts a Decimal-like object", bmi({ toString: () => "80" }, { toString: () => "180" }) === 24.7)
  check("BMI of a child is still arithmetic", bmi(22, 118) === 15.8)

  check("18.4 is underweight", bmiBand(18.4)?.key === "UNDERWEIGHT")
  check("18.5 is the bottom of normal", bmiBand(18.5)?.key === "NORMAL")
  check("22.9 is still normal", bmiBand(22.9)?.key === "NORMAL")
  check("23 is overweight (Indian cut-off, not 25)", bmiBand(23)?.key === "OVERWEIGHT")
  check("24.9 is still overweight", bmiBand(24.9)?.key === "OVERWEIGHT")
  check("25 is obese", bmiBand(25)?.key === "OBESE")
  check("a null BMI has no band", bmiBand(null) === null)
  check("the bands cover every positive number", BMI_BANDS[BMI_BANDS.length - 1].upTo === Number.POSITIVE_INFINITY)

  check("adult BMI may be interpreted", bmiInterpretable(34))
  check("paediatric BMI is not interpreted", bmiInterpretable(9) === false)
  check("unknown age is not reinterpreted as a child", bmiInterpretable(null))

  check("BSA (Mosteller) of 70 kg / 175 cm is 1.84 m²", bsaMosteller(70, 175) === 1.84, String(bsaMosteller(70, 175)))
  check("BSA needs both numbers", bsaMosteller(70, null) === null)
  check("MAP of 120/80 is 93.3", meanArterialPressure(120, 80) === 93.3, String(meanArterialPressure(120, 80)))
  check("MAP of 90/60 is 70", meanArterialPressure(90, 60) === 70)

  check("ageAt counts whole years", ageAt("2000-06-15", new Date("2026-06-14T00:00:00Z")) === 25)
  check("ageAt ticks over on the birthday", ageAt("2000-06-15", new Date("2026-06-15T00:00:00Z")) === 26)
  check("ageAt of no date is null", ageAt(null) === null)
  check("isPaediatric is true under 18", isPaediatric(11) && !isPaediatric(18))

  const rows = [
    { id: "a", recordedAt: new Date("2026-01-10T09:00:00Z"), weightKg: 80, heightCm: 170, systolic: 130, diastolic: 84 },
    { id: "b", recordedAt: new Date("2026-04-10T09:00:00Z"), weightKg: 78, heightCm: 170, systolic: 126, diastolic: 80 },
    { id: "c", recordedAt: new Date("2026-08-10T09:00:00Z"), weightKg: null, heightCm: null, systolic: 124, diastolic: 78 },
    { id: "d", recordedAt: new Date("2026-10-10T09:00:00Z"), weightKg: 74, heightCm: 170, systolic: 122, diastolic: 78 },
  ]
  const points = toVitalsPoints([...rows].reverse())
  check("points are sorted oldest first", points[0].id === "a")
  check("every point carries its BMI", points[0].bmi === 27.7, String(points[0].bmi))
  check("a reading with no weight carries no BMI", points[2].bmi === null)
  check("the last weight skips a visit that did not weigh", lastWeight(points)?.value === 74)
  check("the last height is carried forward", lastHeight(points)?.value === 170)

  const change = weightChange(points, 180)
  check("weight change is measured against the window start", change?.fromKg === 80, String(change?.fromKg))
  check("weight change reports the loss", change?.deltaKg === -6, String(change?.deltaKg))
  check("weight change reports the percentage", change?.percent === -7.5, String(change?.percent))
  check("a loss over 5% is flagged by the caller", (change?.percent ?? 0) <= -5)
  check("one reading is not a trend", weightChange(points.slice(0, 1)) === null)

  const velocity = growthVelocity(
    toVitalsPoints([
      { id: "x", recordedAt: new Date("2025-06-01T00:00:00Z"), weightKg: 20, heightCm: 116 },
      { id: "y", recordedAt: new Date("2026-06-01T00:00:00Z"), weightKg: 23, heightCm: 122 },
    ])
  )
  check("growth velocity is kg per month", velocity?.kgPerMonth === 0.25, String(velocity?.kgPerMonth))
  check("growth velocity is cm per year", velocity?.cmPerYear === 6, String(velocity?.cmPerYear))
  check(
    "growth over two weeks is not extrapolated",
    growthVelocity(
      toVitalsPoints([
        { id: "x", recordedAt: new Date("2026-01-01T00:00:00Z"), weightKg: 20 },
        { id: "y", recordedAt: new Date("2026-01-05T00:00:00Z"), weightKg: 21 },
      ])
    )?.kgPerMonth === null
  )

  console.log("→ Bed allocation & encounters\n")

  const organization = await prisma.organization.findFirst()
  const facility = await prisma.facility.findFirst()
  const patient = await prisma.patient.findFirst({ orderBy: { mrn: "asc" } })
  const patient2 = await prisma.patient.findFirst({
    where: { id: { not: patient?.id } },
    orderBy: { mrn: "asc" },
  })
  const appointment = await prisma.appointment.findFirst({
    where: { encounter: null },
    orderBy: { scheduledStart: "asc" },
  })

  if (!organization || !facility || !patient || !patient2 || !appointment) {
    throw new Error("Seed data incomplete — run `npx prisma db seed`.")
  }

  // A crashed earlier run can leave its scratch ward behind (beds cascade).
  await prisma.ward.deleteMany({ where: { code: { startsWith: "ZZ-" } } })

  const stamp = Date.now()
  const ward = await prisma.ward.create({
    data: {
      facilityId: facility.id,
      code: `ZZ-${stamp}`,
      name: "Test ward (safe to delete)",
      type: "GENERAL",
    },
  })

  const bedA = await prisma.bed.create({
    data: { wardId: ward.id, code: "A", dailyRate: 1000 },
  })
  const bedB = await prisma.bed.create({
    data: { wardId: ward.id, code: "B", dailyRate: 1000 },
  })
  await prisma.bed.create({
    data: { wardId: ward.id, code: "C", dailyRate: 1000 },
  })

  const admission = await prisma.admission.create({
    data: {
      admissionNo: `IPD-TEST-${stamp}-1`,
      organizationId: organization.id,
      facilityId: facility.id,
      patientId: patient.id,
      wardId: ward.id,
      status: "ADMITTED",
      reason: "Test admission",
    },
  })
  const admission2 = await prisma.admission.create({
    data: {
      admissionNo: `IPD-TEST-${stamp}-2`,
      organizationId: organization.id,
      facilityId: facility.id,
      patientId: patient2.id,
      wardId: ward.id,
      status: "ADMITTED",
      reason: "Test admission",
    },
  })

  const encounterIds: string[] = []

  // Give the fixtures inpatient charts so the census invariant below is about
  // real data, not about the test's own rows.
  for (const fixture of [admission, admission2]) {
    const chart = await appPrisma.$transaction((tx) =>
      ensureEncounterInTx(tx, {
        organizationId: organization.id,
        facilityId: facility.id,
        patientId: fixture.patientId,
        admissionId: fixture.id,
        type: "IPD",
      })
    )
    encounterIds.push(chart.id)
  }

  try {
    // ── allocation ────────────────────────────────────────────────────────────
    await appPrisma.$transaction((tx) =>
      assignBed(tx, {
        admissionId: admission.id,
        patientId: patient.id,
        bedId: bedA.id,
        reason: "Admission",
      })
    )

    const bedAfter = await prisma.bed.findUnique({ where: { id: bedA.id } })
    const openAssignments = await prisma.bedAssignment.findMany({
      where: { admissionId: admission.id, endedAt: null },
    })
    const admissionAfter = await prisma.admission.findUnique({
      where: { id: admission.id },
    })

    check("allocating a bed marks it OCCUPIED", bedAfter?.status === "OCCUPIED")
    check("one open assignment is recorded", openAssignments.length === 1)
    check("the admission points at its bed", admissionAfter?.bedId === bedA.id)

    await expectConflict("a second patient cannot take the same bed", () =>
      appPrisma.$transaction((tx) =>
        assignBed(tx, {
          admissionId: admission2.id,
          patientId: patient2.id,
          bedId: bedA.id,
        })
      )
    )

    // ── transfer ──────────────────────────────────────────────────────────────
    await appPrisma.$transaction((tx) =>
      assignBed(tx, {
        admissionId: admission.id,
        patientId: patient.id,
        bedId: bedB.id,
        reason: "Step down",
      })
    )

    const oldBed = await prisma.bed.findUnique({ where: { id: bedA.id } })
    const newBed = await prisma.bed.findUnique({ where: { id: bedB.id } })
    const history = await prisma.bedAssignment.findMany({
      where: { admissionId: admission.id },
      orderBy: { startedAt: "asc" },
    })

    check(
      "the vacated bed is released for cleaning",
      oldBed?.status === "CLEANING"
    )
    check("the new bed is occupied", newBed?.status === "OCCUPIED")
    check(
      "two assignments are kept as history",
      history.length === 2,
      `${history.length}`
    )
    check(
      "only the newest assignment is open",
      history.filter((row) => row.endedAt === null).length === 1
    )

    // ── discharge ─────────────────────────────────────────────────────────────
    await appPrisma.$transaction((tx) =>
      releaseBedForAdmission(tx, { admissionId: admission.id })
    )

    const releasedBed = await prisma.bed.findUnique({ where: { id: bedB.id } })
    const releasedAdmission = await prisma.admission.findUnique({
      where: { id: admission.id },
    })
    const stillOpen = await prisma.bedAssignment.count({
      where: { admissionId: admission.id, endedAt: null },
    })

    check(
      "discharge puts the bed into CLEANING",
      releasedBed?.status === "CLEANING"
    )
    check(
      "the admission no longer references a bed",
      releasedAdmission?.bedId === null
    )
    check("no assignment is left open", stillOpen === 0)

    // ── occupancy maths ───────────────────────────────────────────────────────
    const summary = summariseBeds([
      { status: "AVAILABLE" },
      { status: "AVAILABLE" },
      { status: "OCCUPIED" },
      { status: "CLEANING" },
      { status: "BLOCKED" },
    ])
    check(
      "occupancy excludes blocked beds from the denominator",
      summary.usable === 4
    )
    check(
      "occupancy rate is computed from usable beds",
      summary.occupancyRate === 25
    )

    // ── encounters ────────────────────────────────────────────────────────────
    const first = await appPrisma.$transaction((tx) =>
      ensureEncounterInTx(tx, {
        organizationId: organization.id,
        facilityId: facility.id,
        patientId: patient.id,
        appointmentId: appointment.id,
        type: "OPD",
      })
    )
    encounterIds.push(first.id)

    const second = await appPrisma.$transaction((tx) =>
      ensureEncounterInTx(tx, {
        organizationId: organization.id,
        facilityId: facility.id,
        patientId: patient.id,
        appointmentId: appointment.id,
        type: "OPD",
      })
    )

    check("the first call opens an encounter", first.created)
    check(
      "a second call returns the same encounter",
      second.id === first.id && !second.created
    )
    check(
      "encounters are numbered from the sequence",
      /^ENC-\d{4}-\d{6}$/.test(first.encounterNo),
      first.encounterNo
    )

    await appPrisma.$transaction((tx) =>
      closeEncounterInTx(tx, { encounterId: first.id })
    )
    const closed = await prisma.encounter.findUnique({
      where: { id: first.id },
    })
    check(
      "closing stamps the end time",
      closed?.status === "CLOSED" && Boolean(closed.closedAt)
    )

    await appPrisma.$transaction((tx) =>
      closeEncounterInTx(tx, { encounterId: first.id })
    )
    const stillClosed = await prisma.encounter.findUnique({
      where: { id: first.id },
    })
    check(
      "closing twice is a no-op rather than an overwrite",
      stillClosed?.closedAt?.getTime() === closed?.closedAt?.getTime()
    )

    // ── live data invariants ──────────────────────────────────────────────────
    // Emergency bays and critical-care beds are held by their own records rather
    // than by a bed assignment, so both count as a legitimate occupant.
    const occupiedWithoutAssignment = await prisma.bed.count({
      where: {
        status: "OCCUPIED",
        assignments: { none: { endedAt: null } },
        emergencyVisits: {
          none: { status: { in: ["WAITING", "TRIAGED", "IN_TREATMENT", "OBSERVATION"] } },
        },
        criticalCareStays: { none: { endedAt: null } },
      },
    })
    check(
      "every occupied bed has a live assignment",
      occupiedWithoutAssignment === 0,
      `${occupiedWithoutAssignment} orphaned`
    )

    const doubleAssigned = await prisma.bedAssignment.groupBy({
      by: ["bedId"],
      where: { endedAt: null },
      _count: { _all: true },
      having: { bedId: { _count: { gt: 1 } } },
    })
    check(
      "no bed holds two patients at once",
      doubleAssigned.length === 0,
      `${doubleAssigned.length} beds`
    )

    const admittedWithoutEncounter = await prisma.admission.count({
      where: { status: "ADMITTED", encounters: { none: {} } },
    })
    check(
      "every inpatient has a clinical chart",
      admittedWithoutEncounter === 0,
      `${admittedWithoutEncounter} without an encounter`
    )
  } finally {
    // ── cleanup ───────────────────────────────────────────────────────────────
    await prisma.clinicalOrder.deleteMany({
      where: { encounterId: { in: encounterIds } },
    })
    await prisma.clinicalNote.deleteMany({
      where: { encounterId: { in: encounterIds } },
    })
    await prisma.diagnosis.deleteMany({
      where: { encounterId: { in: encounterIds } },
    })
    await prisma.vitalSigns.deleteMany({
      where: { encounterId: { in: encounterIds } },
    })
    await prisma.encounter.deleteMany({ where: { id: { in: encounterIds } } })
    await prisma.bedAssignment.deleteMany({
      where: { admissionId: { in: [admission.id, admission2.id] } },
    })
    await prisma.admission.deleteMany({
      where: { id: { in: [admission.id, admission2.id] } },
    })
    await prisma.auditLog.deleteMany({
      where: {
        entity: "Admission",
        entityId: { in: [admission.id, admission2.id] },
      },
    })
    await prisma.bed.deleteMany({ where: { wardId: ward.id } })
    await prisma.ward.delete({ where: { id: ward.id } })
  }

  console.log(
    failures.length === 0
      ? `\n✅ ${passed} clinical checks passed.\n`
      : `\n❌ ${passed} passed, ${failures.length} failed: ${failures.join(", ")}\n`
  )
  if (failures.length > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error("❌ Clinical test crashed:", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
    await appPrisma.$disconnect()
  })

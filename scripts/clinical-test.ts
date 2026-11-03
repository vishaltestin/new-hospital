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

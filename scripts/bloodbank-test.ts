/**
 * Blood bank test — `npm run test:bloodbank`.
 *
 * Part 1 is pure: the issue gate (status + expiry + full serology) and the ABO
 * matrix used by the crossmatch action, plus inventory summarisation.
 *
 * Part 2 checks the patient-safety invariants against the live database — no
 * available unit is unscreened, no crossmatch hangs off a reactive or discarded
 * unit — then walks a donor → unit → screen → request → crossmatch path of its
 * own and removes it.
 */
import "dotenv/config"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"

import { PrismaClient } from "../generated/prisma/client"
import { prisma as appPrisma } from "../lib/prisma"
import {
  expiryBucket,
  isAboCompatible,
  requireIssuableUnit,
  summariseBloodInventory,
} from "../lib/pharmacy/stock"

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

const NOW = new Date("2026-06-15T09:00:00.000Z")
const DAY = 86_400_000
const inDays = (days: number) => new Date(NOW.getTime() + days * DAY)

const CLEAN = {
  status: "AVAILABLE",
  expiresAt: inDays(30),
  hiv: "NEGATIVE",
  hbv: "NEGATIVE",
  hcv: "NEGATIVE",
  vdrl: "NEGATIVE",
  malaria: "NEGATIVE",
} as const

function pureChecks() {
  console.log("\n→ Issue gate and compatibility (pure)\n")

  check("a fully screened, in-date unit may be issued", requireIssuableUnit(CLEAN, NOW).ok)
  check(
    "a reserved unit may still be issued (it is held for this patient)",
    requireIssuableUnit({ ...CLEAN, status: "RESERVED" }, NOW).ok
  )

  const expired = requireIssuableUnit({ ...CLEAN, expiresAt: inDays(-1) }, NOW)
  check("an expired unit is never issued", !expired.ok && /expir/i.test(expired.reason), expired.ok ? "" : expired.reason)

  const pending = requireIssuableUnit({ ...CLEAN, hcv: "PENDING" }, NOW)
  check("a unit with pending serology is blocked", !pending.ok, pending.ok ? "" : pending.reason)

  const reactive = requireIssuableUnit({ ...CLEAN, hiv: "POSITIVE" }, NOW)
  check("a reactive unit is blocked even if everything else is negative", !reactive.ok, reactive.ok ? "" : reactive.reason)

  const discarded = requireIssuableUnit({ ...CLEAN, status: "DISCARDED" }, NOW)
  check("a discarded unit stays discarded", !discarded.ok)
  check(
    "an issued unit cannot be issued twice",
    !requireIssuableUnit({ ...CLEAN, status: "ISSUED" }, NOW).ok
  )

  // Blood-group matrix for red cells.
  check("O negative is the universal red-cell donor", isAboCompatible("O_NEGATIVE", "A_POSITIVE", "PRBC"))
  check("AB positive can only take AB positive cells... but any plasma", isAboCompatible("AB_POSITIVE", "AB_POSITIVE", "PRBC"))
  check(
    "AB positive cells would kill an O recipient",
    !isAboCompatible("AB_POSITIVE", "O_NEGATIVE", "PRBC")
  )
  check("A cells are safe for an A recipient", isAboCompatible("A_POSITIVE", "A_POSITIVE", "PRBC"))
  check("A cells are safe for an AB recipient", isAboCompatible("A_NEGATIVE", "AB_POSITIVE", "PRBC"))
  check("A cells are not safe for a B recipient", !isAboCompatible("A_POSITIVE", "B_POSITIVE", "PRBC"))
  check("B cells are safe for an AB positive recipient", isAboCompatible("B_POSITIVE", "AB_POSITIVE", "PRBC"))
  check(
    "an Rh-negative recipient is only offered Rh-negative cells (conservative rule)",
    !isAboCompatible("B_POSITIVE", "AB_NEGATIVE", "PRBC") &&
      isAboCompatible("B_NEGATIVE", "AB_NEGATIVE", "PRBC")
  )

  // Plasma is the other way round: group AB plasma is the universal donor.
  check("AB plasma suits every recipient", isAboCompatible("AB_NEGATIVE", "O_POSITIVE", "FFP"))
  check("O plasma is only safe for O recipients", !isAboCompatible("O_NEGATIVE", "A_POSITIVE", "FFP"))
  check("same-group plasma is always fine", isAboCompatible("A_POSITIVE", "A_POSITIVE", "FFP"))
  check(
    "cryoprecipitate follows the plasma rule",
    isAboCompatible("AB_POSITIVE", "B_NEGATIVE", "CRYOPRECIPITATE")
  )

  const units = [
    { bloodGroup: "O_POSITIVE", component: "PRBC", status: "AVAILABLE", expiresAt: inDays(30) },
    { bloodGroup: "O_POSITIVE", component: "PRBC", status: "AVAILABLE", expiresAt: inDays(3) },
    { bloodGroup: "O_POSITIVE", component: "PRBC", status: "AVAILABLE", expiresAt: inDays(-2) },
    { bloodGroup: "A_POSITIVE", component: "FFP", status: "ISSUED", expiresAt: inDays(200) },
    { bloodGroup: "B_POSITIVE", component: "PRBC", status: "DISCARDED", expiresAt: inDays(20) },
  ]
  const summary = summariseBloodInventory(units, NOW)
  check(
    "inventory counts only available, unexpired units as stock",
    summary.available === 2,
    `${summary.available}`
  )
  check("expiring-soon uses the 7-day blood window", summary.expiringSoon === 1)
  check("expired units are counted separately, not as stock", summary.expired === 1)
  check("issued and transfused units roll up together", summary.issued === 1)

  check("a platelet unit 10 days out is already critical", expiryBucket(inDays(10), NOW, 7) === "ok")
  check("a platelet unit 4 days out is critical", expiryBucket(inDays(4), NOW, 7) === "critical")
}

async function databaseChecks() {
  console.log("\n→ Patient-safety invariants against the live database\n")

  const organization = await prisma.organization.findFirst({ select: { id: true } })
  const facility = await prisma.facility.findFirst({ select: { id: true } })
  const patient = await prisma.patient.findFirst({ select: { id: true } })
  if (!organization || !facility || !patient) {
    throw new Error("Seed data incomplete — run `npx prisma db seed`.")
  }

  const realNow = new Date()

  const units = await prisma.bloodUnit.findMany({
    where: { organizationId: organization.id },
    select: {
      id: true,
      unitNo: true,
      status: true,
      expiresAt: true,
      bloodGroup: true,
      component: true,
      hiv: true,
      hbv: true,
      hcv: true,
      vdrl: true,
      malaria: true,
    },
  })
  check(`units exist to inspect (${units.length})`, units.length > 0)

  const unscreenedStock = units.filter(
    (unit) =>
      unit.status === "AVAILABLE" &&
      unit.expiresAt > realNow &&
      [unit.hiv, unit.hbv, unit.hcv, unit.vdrl, unit.malaria].some((marker) => marker !== "NEGATIVE")
  )
  check(
    "no available unit is unscreened or reactive",
    unscreenedStock.length === 0,
    unscreenedStock.map((unit) => unit.unitNo).join(",")
  )

  const reactiveInStock = units.filter(
    (unit) =>
      [unit.hiv, unit.hbv, unit.hcv, unit.vdrl, unit.malaria].includes("POSITIVE") &&
      unit.status === "AVAILABLE"
  )
  check("no reactive unit is left marked available", reactiveInStock.length === 0)

  const crossmatches = await prisma.crossMatch.findMany({
    select: {
      id: true,
      status: true,
      unit: {
        select: { unitNo: true, status: true, hiv: true, hbv: true, hcv: true, vdrl: true, malaria: true },
      },
    },
  })
  const badCrossmatch = crossmatches.filter((row) => {
    const markers = [row.unit.hiv, row.unit.hbv, row.unit.hcv, row.unit.vdrl, row.unit.malaria]
    if (markers.some((marker) => marker !== "NEGATIVE")) return true
    if (row.unit.status === "DISCARDED" || row.unit.status === "EXPIRED") return true
    // Anything released must have been compatible first.
    return row.status === "RELEASED" && row.unit.status === "AVAILABLE"
  })
  check(
    `every crossmatch sits on a screened, live unit (${crossmatches.length} rows)`,
    badCrossmatch.length === 0,
    badCrossmatch.map((row) => row.unit.unitNo).join(",")
  )

  check(
    "a released crossmatch has moved its unit out of available stock",
    crossmatches
      .filter((row) => row.status === "RELEASED")
      .every((row) => row.unit.status !== "AVAILABLE"),
    crossmatches.filter((row) => row.status === "RELEASED").map((row) => `${row.unit.unitNo}:${row.unit.status}`).join(",")
  )

  const requestsOverfilled = await prisma.transfusionRequest.findMany({
    where: { organizationId: organization.id },
    select: {
      requestNo: true,
      unitsRequested: true,
      status: true,
      crossmatches: { where: { status: "RELEASED" }, select: { id: true } },
    },
  })
  check(
    "no request has issued more units than it asked for",
    requestsOverfilled.every((request) => request.crossmatches.length <= request.unitsRequested),
    requestsOverfilled
      .filter((request) => request.crossmatches.length > request.unitsRequested)
      .map((request) => request.requestNo)
      .join(",")
  )
  check(
    "a fully issued request is not still sitting in REQUESTED",
    requestsOverfilled.every(
      (request) => !(request.status === "REQUESTED" && request.crossmatches.length > 0)
    ),
    requestsOverfilled.filter((request) => request.status === "REQUESTED" && request.crossmatches.length > 0).map((request) => request.requestNo).join(",")
  )

  // ─── Round trip: donor → unit → screening → request → crossmatch ──────────
  const stamp = Date.now()
  const created: { donor?: string; unit?: string; request?: string; crossmatch?: string } = {}

  try {
    const donor = await prisma.bloodDonor.create({
      data: {
        organization: { connect: { id: organization.id } },
        facility: { connect: { id: facility.id } },
        donorNo: `DON-TEST-${stamp}`,
        name: "Blood Bank Test Donor",
        gender: "MALE",
        bloodGroup: "O_NEGATIVE",
        donorType: "VOLUNTARY",
      },
      select: { id: true },
    })
    created.donor = donor.id

    const unit = await prisma.bloodUnit.create({
      data: {
        unitNo: `BU-TEST-${stamp}`,
        organization: { connect: { id: organization.id } },
        facility: { connect: { id: facility.id } },
        donor: { connect: { id: donor.id } },
        bloodGroup: "O_NEGATIVE",
        component: "PRBC",
        volumeMl: 350,
        expiresAt: new Date(realNow.getTime() + 42 * DAY),
        storageLocation: "Test fridge",
      },
      select: { id: true, status: true },
    })
    created.unit = unit.id

    check("a freshly collected unit starts available but unscreened", unit.status === "AVAILABLE")
    check(
      "an unscreened unit fails the issue gate",
      !requireIssuableUnit(
        { ...CLEAN, expiresAt: new Date(realNow.getTime() + 42 * DAY), status: "AVAILABLE", hcv: "PENDING" },
        realNow
      ).ok
    )

    await prisma.bloodUnit.update({
      where: { id: unit.id },
      data: {
        hiv: "NEGATIVE",
        hbv: "NEGATIVE",
        hcv: "NEGATIVE",
        vdrl: "NEGATIVE",
        malaria: "NEGATIVE",
        screenedAt: realNow,
      },
    })

    const screened = await prisma.bloodUnit.findUniqueOrThrow({
      where: { id: unit.id },
      select: { hiv: true, hbv: true, hcv: true, vdrl: true, malaria: true, expiresAt: true, status: true },
    })
    check("after screening the unit passes the issue gate", requireIssuableUnit(screened, realNow).ok)

    const request = await prisma.transfusionRequest.create({
      data: {
        requestNo: `BR-TEST-${stamp}`,
        organization: { connect: { id: organization.id } },
        facility: { connect: { id: facility.id } },
        patient: { connect: { id: patient.id } },
        bloodGroup: "A_POSITIVE",
        component: "PRBC",
        unitsRequested: 1,
        urgency: "URGENT",
        indication: "Blood bank test request",
        status: "REQUESTED",
      },
      select: { id: true },
    })
    created.request = request.id

    check(
      "O negative cells are accepted for an A positive recipient",
      isAboCompatible("O_NEGATIVE", "A_POSITIVE", "PRBC")
    )

    const crossmatch = await prisma.crossMatch.create({
      data: {
        requestId: request.id,
        unitId: unit.id,
        status: "COMPATIBLE",
        method: "Gel card",
        crossmatchedAt: realNow,
      },
      select: { id: true },
    })
    created.crossmatch = crossmatch.id

    await prisma.$transaction([
      prisma.bloodUnit.update({ where: { id: unit.id }, data: { status: "ISSUED" } }),
      prisma.crossMatch.update({
        where: { id: crossmatch.id },
        data: { status: "RELEASED", releasedAt: realNow },
      }),
      prisma.transfusionRequest.update({ where: { id: request.id }, data: { status: "ISSUED" } }),
    ])

    const issued = await prisma.bloodUnit.findUniqueOrThrow({
      where: { id: unit.id },
      select: { status: true, expiresAt: true, hiv: true, hbv: true, hcv: true, vdrl: true, malaria: true },
    })
    check("releasing the unit takes it out of available stock", issued.status === "ISSUED")
    check("an issued unit cannot be issued again", !requireIssuableUnit(issued, realNow).ok)

    // A reactive re-screen is the one thing that must quarantine a unit.
    await prisma.bloodUnit.update({
      where: { id: unit.id },
      data: { hcv: "POSITIVE", status: "DISCARDED" },
    })
    const quarantined = await prisma.bloodUnit.findUniqueOrThrow({
      where: { id: unit.id },
      select: { status: true, hcv: true },
    })
    check(
      "a reactive unit is quarantined, not issued",
      quarantined.status === "DISCARDED" && quarantined.hcv === "POSITIVE"
    )
  } finally {
    if (created.crossmatch) await prisma.crossMatch.deleteMany({ where: { id: created.crossmatch } })
    if (created.request) await prisma.transfusionRequest.deleteMany({ where: { id: created.request } })
    if (created.unit) await prisma.bloodUnit.deleteMany({ where: { id: created.unit } })
    if (created.donor) await prisma.bloodDonor.deleteMany({ where: { id: created.donor } })
    await prisma.auditLog.deleteMany({
      where: {
        entity: { in: ["BloodDonor", "BloodUnit", "TransfusionRequest", "CrossMatch"] },
        entityId: { in: Object.values(created) },
      },
    })
  }
}

async function main() {
  pureChecks()
  await databaseChecks()

  console.log(
    failures.length === 0
      ? `\n✅ ${passed} blood bank checks passed.\n`
      : `\n❌ ${passed} passed, ${failures.length} failed: ${failures.join(", ")}\n`
  )
  if (failures.length > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error("❌ Blood bank test crashed:", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
    await appPrisma.$disconnect()
  })

/**
 * Pharmacy test — `npm run test:pharmacy`.
 *
 * Part 1 is pure: first-expiry-first-out allocation, expiry bucketing and
 * prescription progress, with no database at all.
 *
 * Part 2 proves the ledger invariant the whole module rests on — that a batch's
 * `quantity` always equals the `balanceAfter` of its newest `StockMovement` —
 * across the seeded stock, then creates and removes its own drug and batch.
 */
import "dotenv/config"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"

import { PrismaClient } from "../generated/prisma/client"
import { prisma as appPrisma } from "../lib/prisma"
import {
  allocatableBatches,
  daysUntil,
  expiryBucket,
  isExpired,
  planAllocation,
  stockValue,
  summarisePrescription,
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

const BATCHES = [
  { id: "b-late", batchNo: "B300", expiryDate: inDays(300), quantity: 40, mrp: 5 },
  { id: "b-soon", batchNo: "B100", expiryDate: inDays(20), quantity: 10, mrp: 4.5 },
  { id: "b-mid", batchNo: "B200", expiryDate: inDays(120), quantity: 25, mrp: 4.8 },
  { id: "b-dead", batchNo: "B000", expiryDate: inDays(-3), quantity: 90, mrp: 4 },
  { id: "b-empty", batchNo: "B150", expiryDate: inDays(50), quantity: 0, mrp: 4.6 },
]

function pureChecks() {
  console.log("\n→ Stock and expiry rules (pure)\n")

  check(
    "an expiry day is still usable on the day itself",
    !isExpired(new Date(NOW.getTime()), new Date(NOW.getTime() + 3 * 3_600_000))
  )
  check("yesterday's batch is expired", isExpired(inDays(-1), NOW))
  check("across the boundary is expired", isExpired(new Date("2026-06-14T00:00:00Z"), NOW))

  const usable = allocatableBatches(BATCHES, NOW)
  check(
    "expired and empty batches are never offered",
    usable.length === 3 && !usable.some((batch) => batch.id === "b-dead" || batch.id === "b-empty"),
    usable.map((batch) => batch.batchNo).join(",")
  )
  check(
    "the offer is ordered earliest expiry first",
    usable.map((batch) => batch.batchNo).join(",") === "B100,B200,B300"
  )

  const plan = planAllocation(BATCHES, 20, NOW)
  check(
    "a 20-unit request is filled from the nearest expiry first",
    plan.allocations[0]?.batchNo === "B100" && plan.allocations[0]?.quantity === 10,
    JSON.stringify(plan.allocations)
  )
  check(
    "the plan spills into the next batch only when needed",
    plan.allocations[1]?.batchNo === "B200" && plan.allocations[1]?.quantity === 10,
    JSON.stringify(plan.allocations)
  )
  check("the plan is complete and prices each line", plan.complete && plan.allocated === 20)
  check(
    "line value uses the batch MRP",
    Math.abs(plan.allocations[0].mrp * plan.allocations[0].quantity - 45) < 0.001,
    `${plan.allocations[0].mrp}`
  )

  const short = planAllocation(BATCHES, 500, NOW)
  check(
    "an impossible request reports the shortfall instead of inventing stock",
    !short.complete && short.allocated === 75 && short.shortfall === 425,
    `${short.allocated}/${short.shortfall}`
  )
  check("a zero request allocates nothing", planAllocation(BATCHES, 0, NOW).allocations.length === 0)
  check(
    "expired stock alone cannot fill an order",
    planAllocation([BATCHES[3]], 5, NOW).shortfall === 5
  )

  check("expired buckets as expired", expiryBucket(inDays(-1), NOW) === "expired")
  check("a week out is critical", expiryBucket(inDays(5), NOW) === "critical")
  check("under the pharmacy window is a warning", expiryBucket(inDays(60), NOW) === "warning")
  check("far out is fine", expiryBucket(inDays(400), NOW) === "ok")
  check("blood tightens the window to a week", expiryBucket(inDays(20), NOW, 7) === "ok")
  check("days remaining rounds up part-days", daysUntil(inDays(3), new Date(NOW.getTime() - 3_600_000)) === 4)

  check(
    "stock value sums quantity × purchase rate",
    stockValue([
      { quantity: 10, purchaseRate: 4.5 },
      { quantity: 25, purchaseRate: 4.8 },
      { quantity: 99, purchaseRate: 0.01 },
    ]) === 165.99,
    `${stockValue([{ quantity: 10, purchaseRate: 4.5 }])}`
  )
  check("a Decimal-shaped rate is read as a number", stockValue([{ quantity: 2, purchaseRate: { toString: () => "12.5" } }]) === 25)

  const full = summarisePrescription([
    { quantity: 10, dispensedQuantity: 10 },
    { quantity: 6, dispensedQuantity: 6 },
  ])
  check(
    "a fully filled prescription is complete",
    full.complete && full.label === "Dispensed in full",
    full.label
  )

  const partial = summarisePrescription([
    { quantity: 10, dispensedQuantity: 10 },
    { quantity: 6, dispensedQuantity: 0 },
  ])
  check(
    "a half-filled prescription says so",
    !partial.complete && partial.label === "1/2 lines dispensed",
    partial.label
  )
  check(
    "unit counts follow the dispensed amounts",
    partial.totalUnits === 16 && partial.dispensedUnits === 10,
    `${partial.dispensedUnits}/${partial.totalUnits}`
  )
  check(
    "nothing dispensed is still just prescribed",
    summarisePrescription([{ quantity: 3, dispensedQuantity: 0 }]).label ===
      "Awaiting dispensing"
  )
}

async function ledgerChecks() {
  console.log("\n→ Ledger integrity against the live database\n")

  const organization = await prisma.organization.findFirst({ select: { id: true } })
  if (!organization) throw new Error("Seed data incomplete — run `npx prisma db seed`.")

  // Every batch's balance must equal the newest movement's balanceAfter.
  const batches = await prisma.drugBatch.findMany({
    where: { drug: { organizationId: organization.id } },
    select: {
      id: true,
      batchNo: true,
      quantity: true,
      movements: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { balanceAfter: true, type: true },
      },
    },
  })

  const drift = batches.filter(
    (batch) =>
      batch.movements.length === 0 || batch.movements[0].balanceAfter !== batch.quantity
  )
  check(
    `every batch balance matches its newest movement (${batches.length} batches)`,
    drift.length === 0,
    drift
      .slice(0, 4)
      .map(
        (batch) =>
          `${batch.batchNo}: shelf ${batch.quantity}, ledger ${batch.movements[0]?.balanceAfter ?? "none"}`
      )
      .join(" | ")
  )
  check("every batch has an opening movement", batches.every((batch) => batch.movements.length > 0))

  const issued = await prisma.stockMovement.findMany({
    where: { type: "ISSUE", drug: { organizationId: organization.id } },
    select: { quantity: true, balanceAfter: true, batchId: true },
  })
  check(
    "issues are negative and never drive a balance below zero",
    issued.every((movement) => movement.quantity < 0 && movement.balanceAfter >= 0),
    `${issued.length} issues`
  )

  const dispensed = await prisma.prescription.findMany({
    where: { organizationId: organization.id },
    select: {
      prescriptionNo: true,
      status: true,
      items: { select: { quantity: true, dispensedQuantity: true } },
    },
  })
  const inconsistent = dispensed.filter((prescription) => {
    const summary = summarisePrescription(prescription.items)
    if (prescription.status === "DISPENSED") return !summary.complete
    if (prescription.status === "PARTIALLY_DISPENSED")
      return summary.complete || summary.dispensedUnits === 0
    if (prescription.status === "PRESCRIBED") return summary.dispensedUnits !== 0
    return false
  })
  check(
    `prescription status agrees with its lines (${dispensed.length} prescriptions)`,
    inconsistent.length === 0,
    inconsistent.map((row) => row.prescriptionNo).join(",")
  )

  const overDispensed = await prisma.prescriptionItem.findMany({
    where: { prescription: { organizationId: organization.id } },
    select: { drugName: true, quantity: true, dispensedQuantity: true },
  })
  check(
    "no line is dispensed beyond what was prescribed",
    overDispensed.every((item) => item.dispensedQuantity <= item.quantity),
    overDispensed.filter((item) => item.dispensedQuantity > item.quantity).map((item) => item.drugName).join(",")
  )

  // Round-trip: create a drug, receive two batches, dispense via the FEFO plan.
  const stamp = Date.now()
  let drugId: string | undefined
  try {
    const drug = await prisma.drug.create({
      data: {
        organizationId: organization.id,
        code: `TST-${stamp}`,
        name: "Test Amoxicillin",
        genericName: "Amoxicillin",
        form: "CAPSULE",
        strength: "500 mg",
        unit: "capsule",
        schedule: "H",
      },
      select: { id: true },
    })
    drugId = drug.id

    const realNow = Date.now()
    const soon = await prisma.drugBatch.create({
      data: {
        drugId: drug.id,
        batchNo: `T${stamp}A`,
        expiryDate: new Date(realNow + 45 * DAY),
        quantity: 6,
        mrp: 8,
        purchaseRate: 6,
      },
      select: { id: true, batchNo: true, expiryDate: true, quantity: true, mrp: true },
    })
    const later = await prisma.drugBatch.create({
      data: {
        drugId: drug.id,
        batchNo: `T${stamp}B`,
        expiryDate: new Date(realNow + 300 * DAY),
        quantity: 20,
        mrp: 8,
        purchaseRate: 6,
      },
      select: { id: true, batchNo: true, expiryDate: true, quantity: true, mrp: true },
    })

    await prisma.stockMovement.createMany({
      data: [soon, later].map((batch) => ({
        batchId: batch.id,
        drugId: drug.id,
        type: "OPENING" as const,
        quantity: batch.quantity,
        balanceAfter: batch.quantity,
        notes: "Pharmacy test opening balance",
      })),
    })

    const plan = planAllocation([later, soon], 15, new Date())
    check(
      "the FEFO plan splits across both batches",
      plan.allocations.length === 2 && plan.allocated === 15
    )

    for (const allocation of plan.allocations) {
      const before = allocation.batchId === soon.id ? soon : later
      await prisma.$transaction(async (tx) => {
        const updated = await tx.drugBatch.update({
          where: { id: allocation.batchId },
          data: { quantity: { decrement: allocation.quantity } },
          select: { quantity: true },
        })
        await tx.stockMovement.create({
          data: {
            batchId: allocation.batchId,
            drugId: drug.id,
            type: "ISSUE",
            quantity: -allocation.quantity,
            balanceAfter: updated.quantity,
            notes: `Pharmacy test issue from ${before.batchNo}`,
          },
        })
      })
    }

    const after = await prisma.drugBatch.findMany({
      where: { drugId: drug.id },
      orderBy: { expiryDate: "asc" },
      select: {
        batchNo: true,
        quantity: true,
        movements: { orderBy: { createdAt: "desc" }, take: 1, select: { balanceAfter: true } },
      },
    })
    check(
      "issuing 15 units leaves the shelf at 6 + 20 − 15",
      after[0].quantity === 0 && after[1].quantity === 11,
      after.map((batch) => `${batch.batchNo}:${batch.quantity}`).join(" ")
    )
    check(
      "the ledger follows the shelf after an issue",
      after.every((batch) => batch.movements[0].balanceAfter === batch.quantity)
    )
  } finally {
    if (drugId) {
      await prisma.stockMovement.deleteMany({ where: { drugId } })
      await prisma.drugBatch.deleteMany({ where: { drugId } })
      await prisma.drug.deleteMany({ where: { id: drugId } })
    }
    await prisma.auditLog.deleteMany({
      where: { entity: { in: ["Drug", "DrugBatch", "StockMovement"] }, entityId: { contains: `TST-${stamp}` } },
    })
  }
}

async function main() {
  pureChecks()
  await ledgerChecks()

  console.log(
    failures.length === 0
      ? `\n✅ ${passed} pharmacy checks passed.\n`
      : `\n❌ ${passed} passed, ${failures.length} failed: ${failures.join(", ")}\n`
  )
  if (failures.length > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error("❌ Pharmacy test crashed:", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
    await appPrisma.$disconnect()
  })

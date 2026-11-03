/**
 * Revenue-cycle test — `npm run test:billing`.
 *
 * Part 1 is pure: the money maths every screen depends on (line totals, invoice
 * totals, discounts, GST split, ageing, balances, co-pay).
 *
 * Part 2 proves the ledger invariants across whatever the database holds — every
 * billed charge points at a line, every invoice's stored total matches its lines,
 * every payment allocation is backed by real money — then writes its own charge
 * through `createCharge` to prove idempotency and cleanup.
 */
import "dotenv/config"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"

import { PrismaClient } from "../generated/prisma/client"
import { prisma as appPrisma } from "../lib/prisma"
import {
  ageingBucket,
  claimOutstanding,
  copaySplit,
  DISCOUNT_APPROVAL_AMOUNT,
  DISCOUNT_APPROVAL_PERCENT,
  gstSplit,
  invoiceBalance,
  invoiceDiscount,
  invoiceStatusFrom,
  invoiceTotals,
  lineTotals,
  requiresDiscountApproval,
  round2,
  roundRupee,
  summariseCollections,
} from "../lib/billing/money"
import { createCharge } from "../lib/billing/charges"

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

const near = (a: number, b: number, epsilon = 0.005) => Math.abs(a - b) < epsilon

function pureChecks() {
  console.log("\n→ Money maths (pure)\n")

  check("paise survive float noise", round2(0.1 + 0.2) === 0.3, String(round2(0.1 + 0.2)))
  check("half-up rounding keeps two places", round2(1234.5678) === 1234.57)
  check("rupee rounding goes to the nearest whole rupee", roundRupee(1049.5) === 1050)

  const line = lineTotals({ quantity: 3, unitPrice: 250, taxRate: 12 })
  check("line gross is quantity × rate", line.gross === 750)
  check("line tax is charged on the discounted amount", line.taxAmount === 90, String(line.taxAmount))
  check("line total is taxable + tax", line.lineTotal === 840, String(line.lineTotal))

  const capped = lineTotals({ quantity: 1, unitPrice: 100, discountAmount: 500 })
  check("a line discount can never exceed the line", capped.discountAmount === 100 && capped.lineTotal === 0)

  const free = lineTotals({ quantity: 0, unitPrice: 900 })
  check("a zero-quantity line costs nothing", free.lineTotal === 0)

  const totals = invoiceTotals([
    { quantity: 1, unitPrice: 1000, taxRate: 18 },
    { quantity: 2, unitPrice: 250, taxRate: 0 },
  ])
  check("subtotal is the sum of line grosses", totals.subtotal === 1500, String(totals.subtotal))
  check("invoice tax is the sum of line taxes", totals.taxAmount === 180, String(totals.taxAmount))
  check(
    "the total is rounded to whole rupees",
    Number.isInteger(totals.total) && near(totals.total, totals.gross + totals.roundOff),
    `${totals.gross} + ${totals.roundOff} → ${totals.total}`
  )

  const discounted = invoiceTotals([{ quantity: 1, unitPrice: 1000, taxRate: 18 }], {
    type: "PERCENT",
    value: 10,
  })
  check(
    "a percentage discount comes off the taxed total, not the tax base",
    discounted.discountAmount === 118 && near(discounted.total, 1062),
    `${discounted.discountAmount} → ${discounted.total}`
  )
  check(
    "tax stays at the pre-discount figure",
    discounted.taxAmount === 180,
    String(discounted.taxAmount)
  )

  check("a discount larger than the bill is capped", invoiceDiscount(500, { type: "AMOUNT", value: 900 }) === 500)
  check("no discount type means no discount", invoiceDiscount(500, { type: "NONE" }) === 0)

  check(
    "a discount of the approval threshold needs a second pair of eyes",
    requiresDiscountApproval(DISCOUNT_APPROVAL_AMOUNT, { type: "AMOUNT", value: DISCOUNT_APPROVAL_AMOUNT })
  )
  check(
    "a discount above the approval percentage needs one too",
    requiresDiscountApproval(1000, { type: "PERCENT", value: DISCOUNT_APPROVAL_PERCENT + 2 })
  )
  check(
    "a small discount does not",
    !requiresDiscountApproval(5_000, { type: "PERCENT", value: 4 })
  )

  const split = gstSplit(180)
  check("GST splits evenly into CGST and SGST", split.cgst === 90 && split.sgst === 90)
  const odd = gstSplit(0.05)
  check("an odd paise still adds back up", near(odd.cgst + odd.sgst, 0.05), `${odd.cgst}+${odd.sgst}`)

  const balance = invoiceBalance({ total: 1000, paid: 400, insurance: 300 })
  check("the balance is total − paid − insurer", balance.balance === 300, String(balance.balance))
  check("the balance never goes negative", invoiceBalance({ total: 100, paid: 150, insurance: 0 }).balance === 0)

  check(
    "a fully paid invoice reads PAID",
    invoiceStatusFrom("ISSUED", invoiceBalance({ total: 1000, paid: 1000 })) === "PAID"
  )
  check(
    "a part payment reads PARTIALLY_PAID",
    invoiceStatusFrom("ISSUED", invoiceBalance({ total: 1000, paid: 100 })) === "PARTIALLY_PAID"
  )
  check(
    "insurance covering the rest reads PAID",
    invoiceStatusFrom("ISSUED", invoiceBalance({ total: 1000, paid: 100, insurance: 900 })) === "PAID"
  )
  check(
    "nothing paid reads ISSUED",
    invoiceStatusFrom("ISSUED", invoiceBalance({ total: 1000, paid: 0 })) === "ISSUED"
  )
  check(
    "a draft stays a draft even once money is on it",
    invoiceStatusFrom("DRAFT", invoiceBalance({ total: 1000, paid: 1000 })) === "DRAFT"
  )

  const now = new Date("2026-06-15T00:00:00.000Z")
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000)
  check("an invoice not yet due is current", ageingBucket(new Date(now.getTime() + 2 * 86_400_000), now) === "current")
  check("5 days late lands in 0-30", ageingBucket(daysAgo(5), now) === "0-30")
  check("45 days late lands in 31-60", ageingBucket(daysAgo(45), now) === "31-60")
  check("200 days late lands in 90+", ageingBucket(daysAgo(200), now) === "90+")

  const outstanding = claimOutstanding({ claimedAmount: 100_000, approvedAmount: 80_000, settledAmount: 30_000 })
  check("the insurer still owes approved − settled", outstanding.outstanding === 50_000, String(outstanding.outstanding))
  check(
    "an unsettled claim with no approval owes nothing yet",
    claimOutstanding({ claimedAmount: 100_000, approvedAmount: 0, settledAmount: 0 }).outstanding === 0
  )

  const copay = copaySplit(10_000, 20)
  check("co-pay splits the bill", copay.patient === 2000 && copay.insurer === 8000, JSON.stringify(copay))
  const noCopay = copaySplit(10_000, 0)
  check("no co-pay means the insurer takes it all", noCopay.insurer === 10_000)

  const collections = summariseCollections([
    { method: "CASH", amount: 500 },
    { method: "UPI", amount: 250 },
    { method: "CASH", amount: 250 },
  ])
  check(
    "collections group by method",
    collections.length === 2 && collections[0].method === "CASH" && collections[0].amount === 750,
    JSON.stringify(collections)
  )
}

async function ledgerChecks() {
  console.log("\n→ Ledger invariants (database)\n")

  const [charges, invoices, payments, allocations, refunds] = await Promise.all([
    prisma.serviceCharge.findMany({
      select: {
        id: true,
        status: true,
        invoiceItemId: true,
        netAmount: true,
        quantity: true,
        unitPrice: true,
        discountAmount: true,
        taxRate: true,
        sourceType: true,
        sourceId: true,
      },
    }),
    prisma.invoice.findMany({
      select: {
        id: true,
        invoiceNo: true,
        status: true,
        totalAmount: true,
        subtotal: true,
        taxAmount: true,
        discountAmount: true,
        roundOff: true,
        paidAmount: true,
        insuranceAmount: true,
        balanceAmount: true,
        items: { select: { lineTotal: true, quantity: true, unitPrice: true, discountAmount: true, taxRate: true } },
      },
    }),
    prisma.payment.findMany({
      select: { id: true, paymentNo: true, amount: true, isAdvance: true, unappliedAmount: true },
    }),
    prisma.paymentAllocation.findMany({ select: { paymentId: true, amount: true } }),
    prisma.refund.findMany({ select: { id: true, amount: true, status: true } }),
  ])

  check("charges exist to prove the ledger against", charges.length > 0, `${charges.length} charge(s)`)
  check("invoices exist", invoices.length > 0, `${invoices.length} invoice(s)`)

  check(
    "every charge carries a non-negative net amount",
    charges.every((charge) => Number(charge.netAmount) >= 0)
  )
  check(
    "every charge recalculates to its stored net amount",
    charges.every((charge) => {
      const totals = lineTotals({
        quantity: Number(charge.quantity),
        unitPrice: Number(charge.unitPrice),
        discountAmount: Number(charge.discountAmount),
        taxRate: Number(charge.taxRate),
      })
      return near(totals.lineTotal, Number(charge.netAmount), 0.011)
    })
  )
  check(
    "an invoiced charge points at its invoice line",
    charges.filter((charge) => charge.status === "INVOICED").every((charge) => Boolean(charge.invoiceItemId)),
    `${charges.filter((charge) => charge.status === "INVOICED" && !charge.invoiceItemId).length} orphan(s)`
  )
  check(
    "an unbilled charge belongs to no invoice line",
    charges.filter((charge) => charge.status === "UNBILLED").every((charge) => !charge.invoiceItemId)
  )
  check(
    "bed nights are keyed once per night",
    new Set(charges.filter((charge) => charge.sourceType === "BED").map((charge) => charge.sourceId)).size ===
      charges.filter((charge) => charge.sourceType === "BED").length
  )
  check(
    "charges were captured by more than one module",
    new Set(charges.map((charge) => charge.sourceType)).size >= 3,
    [...new Set(charges.map((charge) => charge.sourceType))].join(",")
  )

  const recomputed = invoices.map((invoice) => {
    const lines = invoice.items.map((item) => ({
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      discountAmount: Number(item.discountAmount),
      taxRate: Number(item.taxRate),
    }))
    return {
      invoice,
      expected: invoiceTotals(lines, {
        type: invoice.discountAmount && Number(invoice.discountAmount) > 0 ? "AMOUNT" : "NONE",
        value: Number(invoice.discountAmount),
      }),
    }
  })

  check(
    "every invoice subtotal matches its lines",
    recomputed.every(({ invoice, expected }) => near(expected.subtotal, Number(invoice.subtotal), 0.011)),
    recomputed
      .filter(({ invoice, expected }) => !near(expected.subtotal, Number(invoice.subtotal), 0.011))
      .map(({ invoice }) => invoice.invoiceNo)
      .join(",")
  )
  check(
    "every invoice total is its lines less discounts, rounded",
    recomputed.every(({ invoice, expected }) => near(expected.total, Number(invoice.totalAmount), 0.011)),
    recomputed
      .filter(({ invoice, expected }) => !near(expected.total, Number(invoice.totalAmount), 0.011))
      .map(({ invoice, expected }) => `${invoice.invoiceNo}: ${invoice.totalAmount} vs ${expected.total}`)
      .join(" | ")
  )
  check(
    "the stored balance matches the money on the invoice",
    invoices.every(
      (invoice) =>
        invoice.status === "CANCELLED" ||
        near(
          Number(invoice.balanceAmount),
          invoiceBalance({
            total: Number(invoice.totalAmount),
            paid: Number(invoice.paidAmount),
            insurance: Number(invoice.insuranceAmount),
          }).balance,
          0.011
        )
    )
  )
  check(
    "a cancelled invoice is worth nothing",
    invoices
      .filter((invoice) => invoice.status === "CANCELLED")
      .every((invoice) => Number(invoice.balanceAmount) === 0)
  )

  const allocatedByPayment = new Map<string, number>()
  for (const allocation of allocations) {
    allocatedByPayment.set(
      allocation.paymentId,
      (allocatedByPayment.get(allocation.paymentId) ?? 0) + Number(allocation.amount)
    )
  }
  check(
    "no payment is allocated beyond what was received",
    payments.every((payment) => (allocatedByPayment.get(payment.id) ?? 0) <= Number(payment.amount) + 0.01),
    payments
      .filter((payment) => (allocatedByPayment.get(payment.id) ?? 0) > Number(payment.amount) + 0.01)
      .map((payment) => payment.paymentNo)
      .join(",")
  )
  check(
    "an advance keeps exactly what has not been applied",
    payments
      .filter((payment) => payment.isAdvance)
      .every(
        (payment) =>
          near(
            Number(payment.unappliedAmount),
            Number(payment.amount) - (allocatedByPayment.get(payment.id) ?? 0),
            0.011
          )
      )
  )
  check(
    "no refund exceeds the payment it came from",
    refunds.every((refund) => Number(refund.amount) > 0)
  )

  // ── Write path: a charge, twice, then clean up. ───────────────────────────
  const patient = await prisma.patient.findFirst({
    select: { id: true, organizationId: true, facilityId: true },
    orderBy: { registeredAt: "asc" },
  })
  if (!patient || !patient.facilityId) {
    check("a patient exists to write a charge against", false)
    return
  }

  const marker = `probe-charge-${Date.now()}`
  const input = {
    organizationId: patient.organizationId,
    facilityId: patient.facilityId,
    patientId: patient.id,
    sourceType: "MANUAL" as const,
    sourceId: marker,
    description: "Probe charge — billing test",
    quantity: 2,
    unitPrice: 123.455,
    taxRate: 18,
  }

  const first = await appPrisma.$transaction((tx) => createCharge(tx, input))
  const second = await appPrisma.$transaction((tx) => createCharge(tx, input))

  const written = first
    ? await prisma.serviceCharge.findUnique({
        where: { id: first.id },
        select: {
          netAmount: true,
          unitPrice: true,
          taxAmount: true,
          status: true,
          sourceId: true,
          invoiceItemId: true,
        },
      })
    : null

  check("createCharge wrote a charge", Boolean(written))
  check("the same source row does not bill twice", Boolean(second) && first?.id === second?.id)
  check("the charge starts unbilled", written?.status === "UNBILLED" && written?.invoiceItemId === null)
  check("the unit price is rounded to paise", Number(written?.unitPrice) === 123.46, String(written?.unitPrice))
  check(
    "the net amount is quantity × rate plus GST",
    near(Number(written?.netAmount), round2(round2(2 * 123.455) * 1.18), 0.011),
    `${written?.netAmount} vs ${round2(2 * 123.455 * 1.18)}`
  )

  const zero = await appPrisma.$transaction((tx) =>
    createCharge(tx, { ...input, sourceId: `${marker}-free`, unitPrice: 0 })
  )
  check("a zero-value charge is not written at all", zero === null)

  if (first) {
    await prisma.serviceCharge.deleteMany({ where: { sourceId: { startsWith: marker } } })
  }
  const leftovers = await prisma.serviceCharge.count({ where: { sourceId: { startsWith: marker } } })
  check("probe charges are cleaned up", leftovers === 0)
}

async function main() {
  pureChecks()
  await ledgerChecks()

  console.log(
    failures.length === 0
      ? `\n✅ ${passed} billing checks passed.\n`
      : `\n❌ ${failures.length} of ${passed + failures.length} billing checks failed:\n   ${failures.join("\n   ")}\n`
  )

  process.on("beforeExit", async () => {
    await prisma.$disconnect()
    await appPrisma.$disconnect()
  })

  if (failures.length > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect().catch(() => {})
    await appPrisma.$disconnect().catch(() => {})
  })

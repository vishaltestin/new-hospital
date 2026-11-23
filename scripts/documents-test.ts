/**
 * Documents test — `npm run test:documents`.
 *
 * Part 1 is pure: amount-in-words for Indian bills, prescription frequency
 * wording, and the dosage-form/route safety rules used by the prescription
 * writer and the `createPrescription` action.
 *
 * Part 2 checks the seeded data the printable documents depend on: every
 * prescription line has a route its form allows, the completed inpatient stay
 * is fully documented, and its final bill reconciles to the rupee.
 */
import "dotenv/config"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"

import { PrismaClient } from "../generated/prisma/client"
import {
  numberInWordsIndian,
  rupeesInWords,
} from "../lib/print/amount-in-words"
import { describeFrequency } from "../lib/print/frequency"
import {
  defaultRouteForForm,
  isRouteCompatible,
  routesForForm,
} from "../lib/pharmacy/routes"
import { PRESCRIPTION_ROUTES } from "../lib/validation/pharmacy"

const url = new URL(process.env.DATABASE_URL ?? "")
const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    connectionLimit: 2,
  }),
})

const failures: string[] = []
let passed = 0
function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) {
    passed += 1
    console.log(`  ✓ ${label}`)
  } else {
    failures.push(label)
    console.log(
      `  ✗ ${label}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`
    )
  }
}

async function main() {
  console.log("\nAmount in words")
  check("zero", numberInWordsIndian(0) === "Zero")
  check("teens", numberInWordsIndian(19) === "Nineteen")
  check("hundreds", numberInWordsIndian(405) === "Four Hundred Five")
  check("thousands", numberInWordsIndian(9090) === "Nine Thousand Ninety")
  check(
    "lakh grouping",
    numberInWordsIndian(125000) === "One Lakh Twenty Five Thousand",
    numberInWordsIndian(125000)
  )
  check(
    "crore grouping",
    numberInWordsIndian(30500000) === "Three Crore Five Lakh",
    numberInWordsIndian(30500000)
  )
  check(
    "rupees only",
    rupeesInWords(20688) ===
      "Rupees Twenty Thousand Six Hundred Eighty Eight Only"
  )
  check(
    "with paise",
    rupeesInWords(1250.5) ===
      "Rupees One Thousand Two Hundred Fifty and Fifty Paise Only",
    rupeesInWords(1250.5)
  )
  check(
    "float noise does not leak paise",
    rupeesInWords(0.1 + 0.2 + 99.7) === "Rupees One Hundred Only",
    rupeesInWords(0.1 + 0.2 + 99.7)
  )

  console.log("\nFrequency wording")
  check("BD", describeFrequency("BD") === "Twice a day")
  check("lower-case tds", describeFrequency("tds") === "Three times a day")
  check("1-0-1", describeFrequency("1-0-1") === "Morning · Night")
  check("0-0-1", describeFrequency("0-0-1") === "Night")
  check("unknown stays silent", describeFrequency("as directed") === null)

  console.log("\nForm / route safety")
  check("injection defaults to IV", defaultRouteForForm("INJECTION") === "IV")
  check("tablet defaults to oral", defaultRouteForForm("TABLET") === "ORAL")
  check(
    "eye drops default to ophthalmic",
    defaultRouteForForm("DROPS") === "OPHTHALMIC"
  )
  check("oral injection rejected", !isRouteCompatible("INJECTION", "ORAL"))
  check("IV tablet rejected", !isRouteCompatible("TABLET", "IV"))
  check("IM injection allowed", isRouteCompatible("INJECTION", "IM"))
  check("nasal drops allowed", isRouteCompatible("DROPS", "NASAL"))
  const injectionRoutes = routesForForm("INJECTION", PRESCRIPTION_ROUTES)
  check(
    "injection menu leads with IV and hides oral",
    injectionRoutes[0] === "IV" && !injectionRoutes.includes("ORAL"),
    injectionRoutes
  )
  check(
    "every form keeps at least one route",
    [
      "TABLET",
      "CAPSULE",
      "SYRUP",
      "SUSPENSION",
      "INJECTION",
      "INHALER",
      "OINTMENT",
      "DROPS",
      "SUPPOSITORY",
      "PATCH",
      "SACHET",
      "OTHER",
    ].every((form) => routesForForm(form, PRESCRIPTION_ROUTES).length > 0)
  )

  console.log("\nSeeded documents")
  const lines = await prisma.prescriptionItem.findMany({
    select: { drugName: true, form: true, route: true },
  })
  const unsafe = lines.filter(
    (line) => !isRouteCompatible(line.form, line.route)
  )
  check(
    `all ${lines.length} prescription lines have a compatible route`,
    unsafe.length === 0,
    unsafe.slice(0, 3)
  )

  const discharged = await prisma.admission.findFirst({
    where: { status: "DISCHARGED" },
    include: {
      diagnoses: true,
      assignments: true,
      clinicalNotes: { where: { status: "SIGNED" } },
      prescriptions: { include: { items: true } },
      invoices: { include: { items: true, allocations: true } },
      bed: true,
    },
  })
  check("a discharged stay exists", Boolean(discharged))
  if (discharged) {
    check(
      "it has a discharge summary and follow-up date",
      Boolean(
        discharged.dischargeSummary &&
        discharged.followUpDate &&
        discharged.dischargeType
      )
    )
    check(
      "it has a primary diagnosis",
      discharged.diagnoses.some((diagnosis) => diagnosis.type === "PRIMARY")
    )
    check(
      "its bed is released",
      discharged.bedId === null &&
        discharged.assignments.every(
          (assignment) => assignment.endedAt !== null
        )
    )
    check("it has signed notes", discharged.clinicalNotes.length >= 3)
    check(
      "it has discharge medication",
      discharged.prescriptions.some((rx) => rx.items.length > 0)
    )
    const invoice = discharged.invoices[0]
    check("its final bill exists and is paid", invoice?.status === "PAID")
    if (invoice) {
      const itemTotal = invoice.items.reduce(
        (sum, item) => sum + Number(item.lineTotal),
        0
      )
      const allocated = invoice.allocations.reduce(
        (sum, allocation) => sum + Number(allocation.amount),
        0
      )
      check(
        "bill lines add up to the total",
        Math.abs(itemTotal - Number(invoice.totalAmount)) < 0.01,
        { itemTotal, total: Number(invoice.totalAmount) }
      )
      check(
        "allocations settle the bill exactly",
        Math.abs(allocated - Number(invoice.paidAmount)) < 0.01 &&
          Number(invoice.balanceAmount) === 0,
        { allocated }
      )
      const nights = invoice.items.filter(
        (item) => item.sourceType === "BED"
      ).length
      const start = new Date(discharged.admittedAt)
      start.setHours(0, 0, 0, 0)
      const end = new Date(discharged.dischargedAt!)
      end.setHours(0, 0, 0, 0)
      const expected =
        Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
      check("bed days follow the calendar-day rule", nights === expected, {
        nights,
        expected,
      })
    }
  }

  console.log("")
  if (failures.length)
    console.log(`❌ ${failures.length} document check(s) failed.`)
  else console.log(`✅ ${passed} document checks passed.`)
  if (failures.length > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error("❌ Documents test crashed:", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

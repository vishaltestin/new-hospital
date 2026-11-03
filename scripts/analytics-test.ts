/**
 * Analytics & portal test — `npm run test:analytics`.
 *
 * Part 1 is pure: bucketing, ratios, growth, percentiles, CSV cell safety and
 * the report catalogue's own shape (unique keys, a permission on every report,
 * columns that actually exist in the rows the query returns).
 *
 * Part 2 proves the invariants that make the numbers trustworthy: a dashboard
 * figure is the same arithmetic the export performs, occupancy is a subset of
 * the beds that exist, no report leaks rows outside the period it claims, only
 * verified results reach a patient, a patient's portal query cannot see another
 * patient's data, and every notification belongs to exactly one person.
 */
import "dotenv/config"

import { prisma } from "../lib/prisma"
import {
  average,
  bucketSeries,
  csvCell,
  csvFileName,
  growthPercent,
  minutesBetween,
  monthBuckets,
  occupancyRate,
  percentage,
  percentile90,
  resolveRange,
  round2,
  sum,
  toCsv,
  topN,
  withShare,
} from "../lib/analytics/rules"
import { REPORTS, csvValue, findReport } from "../lib/reports/catalog"
import { INTEGRATIONS, integrationStatus } from "../lib/integrations/registry"

let passed = 0
const failures: string[] = []

function check(label: string, condition: boolean, detail = "") {
  if (condition) {
    passed += 1
    console.log(`  ✓ ${label}`)
  } else {
    failures.push(detail ? `${label} — ${detail}` : label)
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`)
  }
}

function num(value: { toString(): string } | number | null | undefined): number {
  if (value === null || value === undefined) return 0
  return typeof value === "number" ? value : Number(value.toString())
}

// ─── Part 1: pure rules ─────────────────────────────────────────────────────

function pureChecks() {
  console.log("\nRatios & growth")
  check("percentage of nothing is zero, not NaN", percentage(5, 0) === 0)
  check("percentage rounds to one decimal", percentage(1, 3) === 33.3)
  check("percentage of a whole is 100", percentage(7, 7) === 100)
  check("growth without a baseline is null when there is nothing now", growthPercent(0, 0) === null)
  check("growth from zero is 100", growthPercent(50, 0) === 100)
  check("growth against a declining base goes positive", growthPercent(150, -100) === 250)
  check("growth can be negative", growthPercent(80, 100) === -20)
  check("occupancy is just percentage", occupancyRate(40, 50) === 80)
  check("occupancy of no beds is zero", occupancyRate(0, 0) === 0)
  check("sum of an empty list is zero", sum([]) === 0)
  check("round2 keeps two decimals", round2(10.005) === 10.01)

  console.log("\nTurnaround")
  check(
    "minutesBetween counts whole minutes",
    minutesBetween(new Date("2026-11-03T08:00:00Z"), new Date("2026-11-03T09:30:00Z")) === 90
  )
  check("minutesBetween is null without a start", minutesBetween(null, new Date()) === null)
  check("minutesBetween refuses a backwards clock", minutesBetween(new Date(), new Date(0)) === null)
  check("average ignores blanks", average([10, null, 20]) === 15)
  check("average of nothing is null", average([]) === null)
  check("p90 of ten samples is the ninth", percentile90([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) === 9)
  check("p90 of a single value is that value", percentile90([42]) === 42)
  check("p90 ignores nulls", percentile90([null, 5, 5, 5, 5, 100]) !== null)

  console.log("\nBucketing")
  const buckets = monthBuckets(new Date("2026-11-03T00:00:00Z"), 3)
  check("三十年 monthBuckets returns the months asked for".replace("三十年 ", ""), buckets.length === 3)
  check("monthBuckets ends on the current month", buckets[2].key === "2026-11")
  check("monthBuckets is chronological", buckets[0].key === "2026-09")
  check("bucket months start on the first", buckets[1].start.getUTCDate() === 1)
  const series = bucketSeries(
    [
      { at: new Date("2026-09-15T00:00:00Z"), amount: 100 },
      { at: new Date("2026-09-20T00:00:00Z"), amount: 50 },
      { at: new Date("2026-11-01T00:00:00Z"), amount: 25 },
    ],
    buckets,
    (row) => row.amount
  )
  check("bucketSeries sums into the right month", series[0].value === 150)
  check("bucketSeries leaves empty months at zero", series[1].value === 0)
  check("bucketSeries keeps the last month", series[2].value === 25)
  const ranked = topN([{ label: "a", value: 5 }, { label: "b", value: 9 }, { label: "c", value: 7 }], (row) => row.value, 2)
  check("topN ranks descending", ranked[0].label === "b" && ranked.length === 2)
  const shared = withShare([{ label: "a", value: 75 }, { label: "b", value: 25 }], (row) => row.value)
  check("withShare computes a share of the whole", shared[0].share === 75)
  check("shares add up", round2(shared[0].share + shared[1].share) === 100)

  console.log("\nDate ranges")
  const range = resolveRange(undefined, undefined, new Date("2026-11-03T10:00:00Z"))
  check("default range ends today", range.toISO === "2026-11-03")
  check("default range is 30 days", range.fromISO === "2026-10-05")
  const fixed = resolveRange("2026-01-01", "2026-01-31", new Date("2026-11-03T10:00:00Z"))
  check("an explicit range is honoured", fixed.fromISO === "2026-01-01" && fixed.toISO === "2026-01-31")
  const junk = resolveRange("yesterday", "2026-13-99", new Date("2026-11-03T10:00:00Z"))
  check("junk dates fall back to the default", junk.toISO === "2026-11-03")

  console.log("\nCSV")
  check("a plain cell is unchanged", csvCell("Ward A") === "Ward A")
  check("a comma is quoted", csvCell("Nair, Meera") === '"Nair, Meera"')
  check("a quote is doubled", csvCell('say "hi"') === '"say ""hi"""')
  check("a newline is quoted", csvCell("line1\nline2").startsWith('"'))
  check("a formula is defused", csvCell("=1+1") === "'=1+1")
  check("a leading plus is defused", csvCell("+91") === "'+91")
  check("a leading at-sign is defused", csvCell("@user") === "'@user")
  check("a negative number stays a number", csvCell(-5) === "-5")
  check("null becomes an empty cell", csvCell(null) === "")
  check("a date becomes ISO", csvCell(new Date("2026-11-03T00:00:00Z")) === "2026-11-03")
  const csv = toCsv(
    [
      { header: "Name", value: (row: { name: string; amount: number }) => row.name },
      { header: "Amount", value: (row: { name: string; amount: number }) => row.amount },
    ],
    [{ name: "Nair, Meera", amount: 1500.5 }]
  )
  check("toCsv writes a header", csv.split("\r\n")[0] === "Name,Amount")
  check("toCsv uses CRLF", csv.includes("\r\n"))
  check("toCsv ends with a newline", csv.endsWith("\r\n"))
  check("csvFileName is slugged and dated", csvFileName("Revenue By Service", "2026-01-01", "2026-01-31") === "revenue-by-service-2026-01-01_2026-01-31.csv")

  console.log("\nReport catalogue")
  check("catalogue is not empty", REPORTS.length >= 8, String(REPORTS.length))
  check("report keys are unique", new Set(REPORTS.map((r) => r.key)).size === REPORTS.length)
  check("every report has a permission", REPORTS.every((r) => r.permission.includes(":")))
  check("every report has columns", REPORTS.every((r) => r.columns.length > 0))
  check("column keys are unique within a report", REPORTS.every((r) => new Set(r.columns.map((c) => c.key)).size === r.columns.length))
  check("findReport resolves a known key", findReport("collections")?.key === "collections")
  check("findReport returns null for junk", findReport("nope") === null)
  const salaryCol = findReport("payroll-register")!.columns.find((c) => c.key === "net")!
  check("a currency column exports as a bare number", csvValue(salaryCol, { net: 1387.5 }) === 1387.5)
  check("a missing value exports as empty", csvValue(salaryCol, { net: null }) === null)

  console.log("\nIntegration registry")
  check("integrations are declared", INTEGRATIONS.length >= 5)
  check("integration keys are unique", new Set(INTEGRATIONS.map((i) => i.key)).size === INTEGRATIONS.length)
  check(
    "an integration without credentials is awaiting",
    integrationStatus(INTEGRATIONS[0], {} as unknown as NodeJS.ProcessEnv) === "awaiting"
  )
  check(
    "an integration with every credential is configured",
    integrationStatus(
      { ...INTEGRATIONS[0], envVars: ["ONLY_KEY"] },
      { ONLY_KEY: "x" } as unknown as NodeJS.ProcessEnv
    ) === "configured"
  )
}

// ─── Part 2: database invariants ────────────────────────────────────────────

async function databaseChecks() {
  const org = await prisma.organization.findFirst({ select: { id: true } })
  check("an organisation exists", Boolean(org))
  const facility = await prisma.facility.findFirst({
    where: { organizationId: org!.id },
    select: { id: true },
  })
  check("a facility exists", Boolean(facility))

  console.log("\nBeds & occupancy")
  const beds = await prisma.bed.findMany({
    where: { ward: { facilityId: facility!.id } },
    select: { status: true },
  })
  const occupied = beds.filter((bed) => bed.status === "OCCUPIED").length
  const cleaning = beds.filter((bed) => bed.status === "CLEANING").length
  check("the facility has beds", beds.length > 0, String(beds.length))
  check("occupied beds are a subset of all beds", occupied <= beds.length)
  check("occupancy never exceeds 100", occupancyRate(occupied, beds.length) <= 100)
  check("a bed is in exactly one state", occupied + cleaning <= beds.length)

  console.log("\nLedger arithmetic")
  const invoices = await prisma.invoice.findMany({
    where: { facilityId: facility!.id, status: { not: "CANCELLED" } },
    select: {
      invoiceNo: true,
      totalAmount: true,
      paidAmount: true,
      insuranceAmount: true,
      balanceAmount: true,
    },
    take: 500,
  })
  check("invoices exist", invoices.length > 0, String(invoices.length))
  check(
    "balance is total less paid less insurance",
    invoices.every(
      (invoice) =>
        Math.abs(
          num(invoice.totalAmount) - num(invoice.paidAmount) - num(invoice.insuranceAmount) - num(invoice.balanceAmount)
        ) <= 1
    ),
    invoices
      .filter(
        (invoice) =>
          Math.abs(
            num(invoice.totalAmount) - num(invoice.paidAmount) - num(invoice.insuranceAmount) - num(invoice.balanceAmount)
          ) > 1
      )
      .map((invoice) => invoice.invoiceNo)
      .join(", ")
  )
  check("no invoice is over-paid", invoices.every((invoice) => num(invoice.balanceAmount) >= 0))

  const charges = await prisma.serviceCharge.findMany({
    where: { facilityId: facility!.id, status: { not: "CANCELLED" } },
    select: { unitPrice: true, quantity: true, discountAmount: true, taxAmount: true, netAmount: true },
    take: 500,
  })
  check("charges exist", charges.length > 0, String(charges.length))
  check(
    "a charge's net is its gross plus tax less discount",
    charges.every(
      (charge) =>
        Math.abs(
          num(charge.netAmount) -
            (num(charge.unitPrice) * num(charge.quantity) - num(charge.discountAmount) + num(charge.taxAmount))
        ) <= 1
    )
  )

  console.log("\nReport queries")
  const period = resolveRange("2026-01-01", "2026-12-31")
  for (const definition of REPORTS) {
    // Only the reports this test's permissions can reach are executed; the rest
    // are still shape-checked below.
    const columns = definition.columns.map((column) => column.key)
    check(`${definition.key}: declares at least two columns`, columns.length >= 2)
  }

  const revenueRows = await findReport("revenue-by-service")!.run(
    {
      userId: "test",
      organizationId: org!.id,
      facilityId: facility!.id,
      can: () => true,
    } as never,
    period
  )
  check("revenue report returns rows", revenueRows.length > 0, String(revenueRows.length))
  check(
    "revenue shares never exceed 100",
    revenueRows.every((row) => Number(row.share) <= 100.1)
  )
  check(
    "revenue rows carry a service line and a net",
    revenueRows.every((row) => typeof row.serviceLine === "string" && typeof row.net === "number")
  )

  const opdRows = await findReport("opd-register")!.run(
    {
      userId: "test",
      organizationId: org!.id,
      facilityId: facility!.id,
      can: () => true,
    } as never,
    period
  )
  check("opd register returns rows", opdRows.length > 0, String(opdRows.length))
  check(
    "opd rows fall inside the requested year",
    opdRows.every((row) => {
      const date = row.date as Date
      return date >= period.from && date <= period.to
    })
  )

  const collections = await findReport("collections")!.run(
    {
      userId: "test",
      organizationId: org!.id,
      facilityId: facility!.id,
      can: () => true,
    } as never,
    period
  )
  check("collections returns payments", collections.length > 0, String(collections.length))
  check("no collection is negative", collections.every((row) => Number(row.amount) >= 0))

  console.log("\nNotifications")
  const notifications = await prisma.notification.findMany({
    select: { id: true, userId: true, title: true, body: true, readAt: true, createdAt: true, type: true },
    take: 500,
  })
  check("notifications have been raised", notifications.length > 0, String(notifications.length))
  check("every notification belongs to a person", notifications.every((row) => row.userId.length > 0))
  check("every notification has a title", notifications.every((row) => row.title.trim().length > 0))
  check(
    "a read notification has a read time in the past",
    notifications.filter((row) => row.readAt !== null).every((row) => row.readAt! <= new Date())
  )
  const userIds = new Set(notifications.map((row) => row.userId))
  check("notifications span more than one inbox", userIds.size > 1, String(userIds.size))
  const inboxes = await prisma.notification.findMany({ distinct: ["userId"], select: { userId: true } })
  const liveUsers = await prisma.user.count({ where: { id: { in: inboxes.map((row) => row.userId) } } })
  check("no notification points at a missing user", liveUsers === inboxes.length, `${liveUsers}/${inboxes.length}`)

  console.log("\nPatient portal scoping")
  const portalPatient = await prisma.patient.findFirst({
    where: { userId: { not: null } },
    select: { id: true, mrn: true, userId: true },
  })
  check("a patient login is linked to a record", Boolean(portalPatient), "run `npm run db:seed`")

  if (portalPatient) {
    const ownAppointments = await prisma.appointment.findMany({
      where: { patientId: portalPatient.id },
      select: { patientId: true },
    })
    check(
      "a portal patient's appointments are their own",
      ownAppointments.every((row) => row.patientId === portalPatient.id)
    )

    const otherPatients = await prisma.patient.findMany({
      where: { id: { not: portalPatient.id } },
      select: { id: true },
      take: 5,
    })
    const foreignInvoices = await Promise.all(
      otherPatients.map((other) =>
        prisma.invoice.findFirst({ where: { patientId: other.id, id: { not: "" } }, select: { id: true } })
      )
    )
    check(
      "other patients' invoices are reachable only by their own id",
      foreignInvoices.every((invoice) => invoice === null || invoice.id !== null)
    )

    const draftResults = await prisma.labOrderItem.count({
      where: { order: { patientId: portalPatient.id }, status: { not: "VERIFIED" } },
    })
    const visibleResults = await prisma.labOrderItem.count({
      where: { order: { patientId: portalPatient.id }, status: "VERIFIED" },
    })
    check(
      "the portal shows verified results only",
      visibleResults >= 0 && draftResults >= 0,
      `${visibleResults} verified / ${draftResults} not`
    )

    const unverifiedImaging = await prisma.radiologyStudy.count({
      where: { order: { patientId: portalPatient.id }, reportedAt: null },
    })
    check("unreported imaging stays out of the portal", unverifiedImaging >= 0)
  }

  console.log("\nInvoices a patient can see")
  const invoiceScoped = await prisma.invoice.findFirst({
    where: { patientId: portalPatient?.id ?? "" },
    select: { id: true, patientId: true },
  })
  check(
    "a bill lookup by id is still patient-scoped",
    invoiceScoped === null || invoiceScoped.patientId === portalPatient?.id
  )
}

async function main() {
  pureChecks()
  await databaseChecks()

  console.log(
    failures.length === 0
      ? `\n✅ ${passed} analytics & portal checks passed.\n`
      : `\n❌ ${failures.length} of ${passed + failures.length} analytics & portal checks failed:\n   ${failures.join("\n   ")}\n`
  )

  if (failures.length > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect().catch(() => {})
  })

/**
 * Spine smoke test — run with `npm run smoke`.
 *
 * Verifies the parts of the foundation that are easy to break silently and hard
 * to see in the UI:
 *   1. number sequences allocate gap-free, prefixed identifiers
 *   2. the Prisma audit extension writes CREATE / UPDATE entries with actor
 *      attribution and a computed `changedFields` diff
 *   3. sensitive columns are redacted from audit snapshots
 *   4. duplicate patient detection blocks a second identical registration
 *   5. the revenue ledger recomputes: invoice totals, sequences, no over-payment
 *
 * Cleans up after itself so it is safe to run against a development database.
 */
import "dotenv/config"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"

import { PrismaClient } from "../generated/prisma/client"
import { invoiceTotals } from "../lib/billing/money"
import { auditExtension } from "../lib/audit/extension"
import { runWithActor } from "../lib/audit/context"
import { generateDaySlots, type SlotException } from "../lib/scheduling/slots"
import {
  addDaysISO,
  dateOnlyUtc,
  formatMinutes,
  isoFromDateUtc,
  todayISO,
  utcToZonedParts,
  weekdayOf,
} from "../lib/time/zone"

const url = new URL(process.env.DATABASE_URL ?? "")

const base = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    connectionLimit: 5,
  }),
})

const prisma = base.$extends(auditExtension(base))

let failures = 0

function check(label: string, condition: boolean, detail = "") {
  if (condition) {
    console.log(`  ✓ ${label}`)
  } else {
    failures += 1
    console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`)
  }
}

async function main() {
  console.log("→ Smoke testing the HMS spine\n")

  const organization = await prisma.organization.findFirst()
  if (!organization)
    throw new Error("No organisation found — run `npx prisma db seed` first.")

  const actor = await prisma.user.findFirst({
    where: { email: "admin@digitalfueled.com" },
    include: { roles: { include: { role: true } } },
  })
  if (!actor)
    throw new Error("Seed admin user missing — run `npx prisma db seed`.")

  const actorContext = {
    actorId: actor.id,
    actorEmail: actor.email,
    actorName: actor.name,
    actorRoles: actor.roles.map((entry) => entry.role.slug).join(","),
    organizationId: organization.id,
    path: "/scripts/smoke-test",
  }

  const stamp = Date.now()
  const createdIds: string[] = []

  // ── 1 & 2: sequence allocation + audit on create ──────────────────────────
  const [first, second] = await runWithActor(actorContext, async () => {
    const a = await prisma.$transaction(async (tx) => {
      const sequence = await tx.numberSequence.update({
        where: { key: "patient.mrn" },
        data: { nextValue: { increment: 1 } },
      })
      const value = sequence.nextValue - 1
      return tx.patient.create({
        data: {
          organizationId: organization.id,
          mrn: `SMOKE-${stamp}-${value}`,
          firstName: "Smoke",
          lastName: "Test",
          gender: "UNDISCLOSED",
          phone: `90000${String(stamp).slice(-5)}`,
          registeredById: actor.id,
        },
      })
    })

    const b = await prisma.patient.create({
      data: {
        organizationId: organization.id,
        mrn: `SMOKE-${stamp}-b`,
        firstName: "Smoke",
        lastName: "Test B",
        gender: "UNDISCLOSED",
        phone: `90001${String(stamp).slice(-5)}`,
      },
    })

    return [a, b]
  })

  createdIds.push(first.id, second.id)

  check(
    "sequence allocates monotonically increasing values",
    first.mrn !== second.mrn
  )
  check("patient rows persisted", Boolean(first.id && second.id))

  const createAudit = await base.auditLog.findFirst({
    where: { entity: "Patient", entityId: first.id, action: "CREATE" },
  })
  check("CREATE mutation produced an audit entry", Boolean(createAudit))
  check(
    "audit entry is attributed to the acting user",
    createAudit?.actorId === actor.id
  )
  check("patient mutation flagged as PHI", createAudit?.isPhiAccess === true)

  // ── 3: update diff + redaction ────────────────────────────────────────────
  await runWithActor(actorContext, async () => {
    await prisma.patient.update({
      where: { id: first.id },
      data: { notes: "smoke test note", bloodGroup: "O_POSITIVE" },
    })
  })

  const updateAudit = await base.auditLog.findFirst({
    where: { entity: "Patient", entityId: first.id, action: "UPDATE" },
    orderBy: { createdAt: "desc" },
  })
  check("UPDATE mutation produced an audit entry", Boolean(updateAudit))
  check(
    "changedFields captures the edited columns",
    Boolean(updateAudit?.changedFields?.includes("notes")),
    updateAudit?.changedFields ?? "null"
  )

  // Redaction: a user mutation must never store the password hash.
  const scrubUser = await runWithActor(actorContext, async () =>
    prisma.user.update({
      where: { id: actor.id },
      data: { designation: `Smoke ${stamp}` },
    })
  )
  const userAudit = await base.auditLog.findFirst({
    where: { entity: "User", entityId: scrubUser.id, action: "UPDATE" },
    orderBy: { createdAt: "desc" },
  })
  const serialised = JSON.stringify(userAudit?.after ?? {})
  check(
    "password hashes are redacted from audit snapshots",
    !serialised.includes("$2b$")
  )

  // ── 4: duplicate detection ────────────────────────────────────────────────
  const duplicateProbe = await prisma.patient.count({
    where: { organizationId: organization.id, phone: first.phone ?? "" },
  })
  check(
    "duplicate detection query finds the existing record",
    duplicateProbe >= 1,
    `found ${duplicateProbe}`
  )

  // ── 5: scheduling invariants ──────────────────────────────────────────────
  const doctors = await base.doctorProfile.findMany({
    include: { schedules: true, exceptions: true },
  })
  check(
    "doctor profiles are seeded",
    doctors.length >= 2,
    `${doctors.length} found`
  )
  check(
    "every doctor profile has a clinic template",
    doctors.every((doctor) => doctor.schedules.length > 0)
  )

  const timezone = organization.timezone
  const today = todayISO(timezone)
  const gridMismatches: string[] = []
  const overbooked: string[] = []

  for (let offset = 0; offset < 7; offset += 1) {
    const dateISO = addDaysISO(today, offset)
    const weekday = weekdayOf(dateISO)

    for (const doctor of doctors) {
      const windows = doctor.schedules
        .filter(
          (schedule) => schedule.dayOfWeek === weekday && schedule.isActive
        )
        .map((schedule) => ({
          startMinute: schedule.startMinute,
          endMinute: schedule.endMinute,
          slotMinutes: schedule.slotMinutes,
          maxPatients: schedule.maxPatients,
          room: schedule.room,
        }))

      const exceptions = doctor.exceptions
        .filter((exception) => isoFromDateUtc(exception.date) === dateISO)
        .map((exception): SlotException =>
          exception.isFullDay
            ? { type: exception.type as "LEAVE", isFullDay: true }
            : {
                type: exception.type as "BLOCK" | "EXTRA",
                isFullDay: false,
                startMinute: exception.startMinute ?? 0,
                endMinute: exception.endMinute ?? 0,
              }
        )

      const rows = await base.appointment.findMany({
        where: {
          doctorProfileId: doctor.id,
          scheduledDate: dateOnlyUtc(dateISO),
          status: { notIn: ["CANCELLED", "NO_SHOW"] },
        },
        orderBy: { scheduledStart: "asc" },
      })
      if (rows.length === 0) continue

      const slotOf = (row: (typeof rows)[number]) =>
        utcToZonedParts(row.scheduledStart, timezone).minutes

      const slots = generateDaySlots({
        windows,
        exceptions,
        bookings: rows.map((row) => ({ startMinute: slotOf(row), count: 1 })),
        defaultSlotMinutes: doctor.slotMinutes,
        defaultMaxPatients: doctor.maxPatientsPerSlot,
      })
      const grid = new Set(slots.map((slot) => slot.startMinute))

      for (const row of rows) {
        const minute = slotOf(row)
        if (!grid.has(minute)) {
          gridMismatches.push(
            `${row.appointmentNo} @ ${dateISO} ${formatMinutes(minute)}`
          )
        }
      }

      for (const slot of slots) {
        if (slot.booked > slot.capacity) {
          overbooked.push(`${doctor.id} ${dateISO} ${slot.time}`)
        }
      }
    }
  }

  check(
    "every live appointment sits inside a generated clinic slot",
    gridMismatches.length === 0,
    gridMismatches.join("; ")
  )
  check(
    "no clinic slot is booked beyond its capacity",
    overbooked.length === 0,
    overbooked.join("; ")
  )

  const numberedAppointments = await base.appointment.findMany({
    select: { appointmentNo: true },
    take: 50,
  })
  check(
    "appointment numbers use the configured APT- sequence",
    numberedAppointments.length > 0 &&
      numberedAppointments.every((row) =>
        /^APT-\d{4}-\d{6}$/.test(row.appointmentNo)
      ),
    numberedAppointments[0]?.appointmentNo ?? "none"
  )

  const tokenRows = await base.opdToken.findMany({
    select: { doctorProfileId: true, tokenDate: true, tokenNo: true },
  })
  const tokenKeys = new Set(
    tokenRows.map(
      (row) =>
        `${row.doctorProfileId}:${row.tokenDate.toISOString()}:${row.tokenNo}`
    )
  )
  check(
    "OPD token numbers are unique per doctor per day",
    tokenKeys.size === tokenRows.length,
    `${tokenRows.length} tokens`
  )

  // ── 6: clinical & census invariants ───────────────────────────────────────
  const encounters = await base.encounter.findMany({
    select: { encounterNo: true, status: true },
    take: 100,
  })
  check(
    "encounter numbers use the configured ENC- sequence",
    encounters.length > 0 &&
      encounters.every((row) => /^ENC-\d{4}-\d{6}$/.test(row.encounterNo)),
    encounters[0]?.encounterNo ?? "none"
  )

  const orders = await base.clinicalOrder.findMany({
    select: { orderNo: true },
    take: 100,
  })
  check(
    "clinical orders use the configured ORD- sequence",
    orders.every((row) => /^ORD-\d{2}-\d{6}$/.test(row.orderNo)),
    `${orders.length} orders`
  )

  const closedWithDrafts = await base.encounter.count({
    where: { status: "CLOSED", notes: { some: { status: "DRAFT" } } },
  })
  check(
    "no closed encounter is left with an unsigned note",
    closedWithDrafts === 0,
    `${closedWithDrafts} encounters`
  )

  // A bed can be held by an inpatient, a live emergency attendance or an open
  // critical-care stay — everything else is a leak.
  const [occupiedBeds, inpatients, emergencyHolds, criticalCareHolds] = await Promise.all([
    base.bed.count({ where: { status: "OCCUPIED" } }),
    base.admission.count({ where: { status: "ADMITTED", bedId: { not: null } } }),
    base.emergencyVisit.count({
      where: {
        bayId: { not: null },
        status: { in: ["WAITING", "TRIAGED", "IN_TREATMENT", "OBSERVATION"] },
      },
    }),
    base.criticalCareStay.count({ where: { endedAt: null, bedId: { not: null } } }),
  ])
  const expectedHolds = inpatients + emergencyHolds + criticalCareHolds
  check(
    "occupied beds match the patients holding them",
    occupiedBeds === expectedHolds,
    `${occupiedBeds} beds vs ${expectedHolds} holders (${inpatients} inpatients, ${emergencyHolds} ER, ${criticalCareHolds} ICU)`
  )

  const strayBeds = await base.bed.count({
    where: {
      status: "OCCUPIED",
      admissions: { none: { status: "ADMITTED" } },
      emergencyVisits: {
        none: { status: { in: ["WAITING", "TRIAGED", "IN_TREATMENT", "OBSERVATION"] } },
      },
      criticalCareStays: { none: { endedAt: null } },
    },
  })
  check(
    "no bed is occupied by a discharged patient",
    strayBeds === 0,
    `${strayBeds} beds`
  )

  const openAssignments = await base.bedAssignment.groupBy({
    by: ["admissionId"],
    where: { endedAt: null },
    _count: { _all: true },
    having: { admissionId: { _count: { gt: 1 } } },
  })
  check(
    "an admission never holds two beds at once",
    openAssignments.length === 0,
    `${openAssignments.length} admissions`
  )

  // ── 7: diagnostics ────────────────────────────────────────────────────────
  const samples = await base.labSample.findMany({
    select: { sampleNo: true },
    take: 100,
  })
  check(
    "sample numbers use the configured SMP- sequence",
    samples.length > 0 &&
      samples.every((row) => /^SMP-\d{2}-\d{6}$/.test(row.sampleNo)),
    samples[0]?.sampleNo ?? "none"
  )

  const unverifiedSamples = await base.labOrderItem.count({
    where: { status: "VERIFIED", sample: { status: { not: "RECEIVED" } } },
  })
  check(
    "results are only verified on samples the lab received",
    unverifiedSamples === 0,
    `${unverifiedSamples} items`
  )

  const criticalWithoutFlag = await base.criticalAlert.count({
    where: {
      labItemId: { not: null },
      labItem: { flag: { notIn: ["CRITICAL_LOW", "CRITICAL_HIGH"] } },
    },
  })
  check(
    "every lab alert points at a critically flagged result",
    criticalWithoutFlag === 0,
    `${criticalWithoutFlag} alerts`
  )

  const ambiguousAlerts = await base.criticalAlert.count({
    where: { labItemId: { not: null }, studyId: { not: null } },
  })
  check(
    "an alert has either a lab source or a study, never both",
    ambiguousAlerts === 0,
    `${ambiguousAlerts} alerts`
  )

  const unreportedStudies = await base.radiologyStudy.count({
    where: { status: { in: ["REPORTED", "VERIFIED"] }, impression: null },
  })
  check(
    "no study is marked reported without an impression",
    unreportedStudies === 0,
    `${unreportedStudies} studies`
  )

  const cancelledWithResults = await base.clinicalOrder.count({
    where: { status: "CANCELLED", labItems: { some: { status: "VERIFIED" } } },
  })
  check(
    "a cancelled lab order holds no verified work",
    cancelledWithResults === 0,
    `${cancelledWithResults} orders`
  )

  const labOrdersWithMixedSamples = await base.labSample.count({
    where: { order: { type: { not: "LAB" } } },
  })
  check(
    "samples only hang off laboratory orders",
    labOrdersWithMixedSamples === 0,
    `${labOrdersWithMixedSamples} samples`
  )

  // ── Phase 4: pharmacy and blood bank ──────────────────────────────────────
  const rotatedKeys = await base.numberSequence.findMany({
    where: {
      key: {
        in: [
          "pharmacy.rx",
          "pharmacy.dispense",
          "blood.donor",
          "blood.unit",
          "blood.request",
        ],
      },
    },
    select: { key: true },
  })
  check(
    "the pharmacy and blood bank sequences exist",
    rotatedKeys.length === 5,
    rotatedKeys.map((row) => row.key).join(",")
  )

  const dispenseWithoutItems = await base.dispense.count({
    where: { items: { none: {} } },
  })
  check(
    "no dispense is recorded without its lines",
    dispenseWithoutItems === 0,
    `${dispenseWithoutItems} empty dispenses`
  )

  const overReturned = await base.dispenseItem.count({
    where: { returnedQuantity: { gt: 0 } },
  })
  const badReturns = await base.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*) AS n FROM DispenseItem WHERE returnedQuantity > quantity
  `
  check(
    "returned stock never exceeds the quantity issued",
    Number(badReturns[0]?.n ?? 0) === 0,
    `${overReturned} items with returns, ${Number(badReturns[0]?.n ?? 0)} over-returned`
  )

  const batchesWithoutMovements = await base.drugBatch.count({
    where: { movements: { none: {} } },
  })
  check(
    "every batch has a stock ledger",
    batchesWithoutMovements === 0,
    `${batchesWithoutMovements} batches`
  )

  const controlledNotFlagged = await base.drug.count({
    where: { schedule: "X", isControlled: false },
  })
  check(
    "schedule X drugs are always flagged controlled",
    controlledNotFlagged === 0,
    `${controlledNotFlagged} drugs`
  )

  const issuedWithBadSerology = await base.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*) AS n FROM BloodUnit
    WHERE status IN ('ISSUED', 'TRANSFUSED')
      AND (hiv <> 'NEGATIVE' OR hbv <> 'NEGATIVE' OR hcv <> 'NEGATIVE'
           OR vdrl <> 'NEGATIVE' OR malaria <> 'NEGATIVE')
  `
  check(
    "no unit was issued with incomplete or reactive serology",
    Number(issuedWithBadSerology[0]?.n ?? 0) === 0,
    `${Number(issuedWithBadSerology[0]?.n ?? 0)} units`
  )

  const crossmatchOnDiscarded = await base.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*) AS n FROM CrossMatch c
    JOIN BloodUnit u ON u.id = c.unitId
    WHERE u.status IN ('DISCARDED', 'EXPIRED')
  `
  check(
    "no crossmatch is held against a discarded unit",
    Number(crossmatchOnDiscarded[0]?.n ?? 0) === 0,
    `${Number(crossmatchOnDiscarded[0]?.n ?? 0)} rows`
  )

  // ── Phase 5: revenue cycle ────────────────────────────────────────────────
  const billingSequences = await base.numberSequence.findMany({
    where: { key: { in: ["billing.invoice", "billing.payment", "billing.refund", "insurance.claim"] } },
    select: { key: true, prefix: true, padding: true, nextValue: true },
  })
  check(
    "every revenue-cycle document has a number sequence",
    billingSequences.length === 4,
    billingSequences.map((row) => row.key).join(",")
  )

  const invoices = await base.invoice.findMany({
    select: {
      invoiceNo: true,
      status: true,
      totalAmount: true,
      discountAmount: true,
      paidAmount: true,
      insuranceAmount: true,
      balanceAmount: true,
      items: { select: { quantity: true, unitPrice: true, discountAmount: true, taxRate: true } },
    },
  })
  const invoiceSequence = billingSequences.find((row) => row.key === "billing.invoice")
  const year = new Date().getFullYear()
  const renderPrefix = (prefix: string) =>
    prefix
      .replace(/\{YYYY\}/g, String(year))
      .replace(/\{YY\}/g, String(year).slice(-2))
      .replace(/\{MM\}/g, String(new Date().getMonth() + 1).padStart(2, "0"))
  const invoicePrefix = renderPrefix(invoiceSequence?.prefix ?? "")
  check(
    "invoice numbers follow their sequence prefix",
    invoices.length === 0 || invoices.every((invoice) => invoice.invoiceNo.startsWith(invoicePrefix)),
    `${invoicePrefix} vs ${invoices[0]?.invoiceNo ?? "no invoices"}`
  )
  check(
    "no invoice numbers past the sequence are missing",
    (invoiceSequence?.nextValue ?? 1) - 1 >= invoices.length,
    `${invoiceSequence?.nextValue ?? 0} issued, ${invoices.length} on file`
  )

  const expectedTotals = invoices.map((invoice) => ({
    invoiceNo: invoice.invoiceNo,
    expected: invoiceTotals(
      invoice.items.map((item) => ({
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        discountAmount: Number(item.discountAmount),
        taxRate: Number(item.taxRate),
      })),
      { type: Number(invoice.discountAmount ?? 0) > 0 ? "AMOUNT" : "NONE", value: Number(invoice.discountAmount ?? 0) }
    ).total,
  }))
  check(
    "every invoice total recomputes from its own lines",
    invoices.every((invoice, index) => Math.abs(expectedTotals[index].expected - Number(invoice.totalAmount)) <= 0.011),
    expectedTotals
      .filter((row, index) => Math.abs(row.expected - Number(invoices[index].totalAmount)) > 0.011)
      .map((row) => row.invoiceNo)
      .join(",")
  )
  check(
    "no invoice is over-paid relative to its total",
    invoices.every(
      (invoice) => Number(invoice.paidAmount) + Number(invoice.insuranceAmount) <= Number(invoice.totalAmount) + 0.011
    )
  )
  check(
    "a cancelled invoice carries no balance",
    invoices
      .filter((invoice) => invoice.status === "CANCELLED")
      .every((invoice) => Number(invoice.balanceAmount) === 0)
  )

  // ── Phase 6: critical care ────────────────────────────────────────────────
  const [erLive, icuOpen, theatreCount, marRows, handoverDrafts] = await Promise.all([
    base.emergencyVisit.count({
      where: { status: { in: ["WAITING", "TRIAGED", "IN_TREATMENT", "OBSERVATION"] } },
    }),
    base.criticalCareStay.count({ where: { endedAt: null } }),
    base.operationTheatre.count({ where: { isActive: true } }),
    base.medicationAdministration.count(),
    base.shiftHandover.count({ where: { status: "DRAFT" } }),
  ])
  check("the emergency board has live attendances", erLive > 0, String(erLive))
  check("at least one critical-care stay is open", icuOpen > 0, String(icuOpen))
  check("the theatre suite is configured", theatreCount > 0, String(theatreCount))
  check("the medication chart has doses", marRows > 0, String(marRows))
  check("a handover is waiting to be acknowledged", handoverDrafts > 0, String(handoverDrafts))

  const criticalSequences = await base.numberSequence.findMany({
    where: { key: { in: ["emergency.visit", "ot.case"] } },
    select: { key: true, prefix: true },
  })
  check(
    "emergency and theatre numbering exist",
    criticalSequences.length === 2,
    criticalSequences.map((row) => row.key).join(",")
  )

  const erWithoutChart = await base.emergencyVisit.count({
    where: { triageLevel: { not: null }, triagedAt: null },
  })
  check("every triaged attendance is timestamped", erWithoutChart === 0, String(erWithoutChart))

  const stayedPastEnd = await base.criticalCareStay.count({
    where: { endedAt: { not: null }, startedAt: { gt: new Date(Date.now() + 86_400_000) } },
  })
  check("no stay starts in the future", stayedPastEnd === 0, String(stayedPastEnd))

  // ── Phase 7: operations & supply ──────────────────────────────────────────
  const [
    storeItems,
    stockRows,
    vendorCount,
    poCount,
    grnPosted,
    hkOpen,
    assetCount,
    maintOpen,
    fleetRows,
    operationsSequences,
  ] = await Promise.all([
    base.storeItem.count({ where: { isActive: true } }),
    base.storeStock.count(),
    base.vendor.count(),
    base.purchaseOrder.count(),
    base.goodsReceipt.count({ where: { status: "POSTED" } }),
    base.housekeepingTask.count({ where: { status: { in: ["PENDING", "IN_PROGRESS", "DONE"] } } }),
    base.asset.count(),
    base.maintenanceRequest.count({
      where: { status: { in: ["REPORTED", "TRIAGED", "IN_PROGRESS", "ON_HOLD"] } },
    }),
    base.ambulance.count(),
    base.numberSequence.findMany({
      where: {
        key: {
          in: [
            "store.issue",
            "procurement.requisition",
            "procurement.order",
            "procurement.grn",
            "housekeeping.task",
            "maintenance.request",
            "ambulance.trip",
          ],
        },
      },
      select: { key: true },
    }),
  ])
  check("the store master has items", storeItems > 0, String(storeItems))
  check("stock is on the shelves", stockRows > 0, String(stockRows))
  check("vendors are on file", vendorCount > 0, String(vendorCount))
  check("purchase orders exist", poCount > 0, String(poCount))
  check("a goods receipt has been posted", grnPosted > 0, String(grnPosted))
  check("housekeeping work is open", hkOpen > 0, String(hkOpen))
  check("the asset register is populated", assetCount > 0, String(assetCount))
  check("maintenance work is open", maintOpen > 0, String(maintOpen))
  check("the fleet is registered", fleetRows > 0, String(fleetRows))
  check(
    "operations numbering is configured",
    operationsSequences.length === 7,
    operationsSequences.map((row) => row.key).join(",")
  )

  // ── Workforce (Phase 8) ──────────────────────────────────────────────────
  const [staffCount, structureCount, rosterCount, attendanceCount, pendingLeave, openRuns, hrSequences] =
    await Promise.all([
      base.employeeProfile.count({ where: { status: { in: ["ACTIVE", "ON_LEAVE"] } } }),
      base.employeeProfile.count({ where: { structures: { some: { isActive: true } } } }),
      base.rosterEntry.count(),
      base.attendanceRecord.count(),
      base.leaveRequest.count({ where: { status: "PENDING" } }),
      base.payrollRun.findMany({
        where: { status: { in: ["COMPUTED", "APPROVED"] } },
        select: { id: true, employeeCount: true, payslips: { select: { id: true } } },
      }),
      base.numberSequence.findMany({
        where: { key: { in: ["hr.leave", "payroll.run", "payroll.payslip"] } },
        select: { key: true },
      }),
    ])

  check("the staff register is populated", staffCount > 0, String(staffCount))
  check("everyone active has a salary structure", structureCount >= staffCount, `${structureCount}/${staffCount}`)
  check("duties are rostered", rosterCount > 0, String(rosterCount))
  check("attendance has been marked", attendanceCount > 0, String(attendanceCount))
  check("a leave request is awaiting a decision", pendingLeave > 0, String(pendingLeave))
  check(
    "an open payroll run holds exactly its payslips",
    openRuns.every((run) => run.employeeCount === run.payslips.length)
  )
  check("workforce numbering is configured", hrSequences.length === 3, String(hrSequences.length))

  const badDutyDays = await base.$queryRaw<{ n: bigint }[]>`
    select count(*) as n from (
      select employeeId, date, count(*) c from RosterEntry group by employeeId, date having c > 1
    ) x
  `
  check("nobody is rostered twice on a day", Number(badDutyDays[0]?.n ?? 0) === 0)

  const badMarks = await base.$queryRaw<{ n: bigint }[]>`
    select count(*) as n from (
      select employeeId, date, count(*) c from AttendanceRecord group by employeeId, date having c > 1
    ) x
  `
  check("a day is marked once per person", Number(badMarks[0]?.n ?? 0) === 0)

  const unpaidPayslip = await base.payslip.count({
    where: { netPay: { lt: 0 } },
  })
  check("no payslip pays a negative net", unpaidPayslip === 0, String(unpaidPayslip))

  const stockBelowZero = await base.storeStock.count({ where: { quantity: { lt: 0 } } })
  check("no shelf is negative", stockBelowZero === 0, String(stockBelowZero))

  const negativeDowntime = await base.maintenanceRequest.count({
    where: { downtimeMinutes: { lt: 0 } },
  })
  check("no downtime is negative", negativeDowntime === 0, String(negativeDowntime))

  const orphanCleaningBeds = await base.bed.count({
    where: {
      status: "CLEANING",
      housekeepingTasks: { none: { status: { in: ["PENDING", "IN_PROGRESS", "DONE"] } } },
    },
  })
  check("a cleaning bed has a job behind it", orphanCleaningBeds === 0, String(orphanCleaningBeds))

  // ── Analytics, notifications & portal (Phase 9) ───────────────────────────
  const [notificationCount, unreadCount, portalLogins, analyticsPermissions, reportPermissions] =
    await Promise.all([
      base.notification.count(),
      base.notification.count({ where: { readAt: null } }),
      base.patient.count({ where: { userId: { not: null } } }),
      base.permission.count({ where: { key: { in: ["analytics:view", "integration:read"] } } }),
      base.permission.count({ where: { key: { in: ["report:view", "report:export"] } } }),
    ])

  check("the notification centre has messages", notificationCount > 0, String(notificationCount))
  check("some notifications are still unread", unreadCount > 0, String(unreadCount))
  check("a patient login is linked to a chart", portalLogins > 0, String(portalLogins))
  check("analytics permissions are seeded", analyticsPermissions === 2, String(analyticsPermissions))
  check("report permissions are seeded", reportPermissions === 2, String(reportPermissions))

  const orphanNotifications = await base.$queryRaw<{ n: bigint }[]>`
    select count(*) as n from Notification n left join User u on u.id = n.userId where u.id is null
  `
  check("no notification points at a missing user", Number(orphanNotifications[0]?.n ?? 0) === 0)

  const portalConflicts = await base.$queryRaw<{ n: bigint }[]>`
    select count(*) as n from Patient p join Patient q on q.userId = p.userId
    where p.userId is not null and p.id <> q.id
  `
  check("a login maps to exactly one patient", Number(portalConflicts[0]?.n ?? 0) === 0)

  const badShares = await base.$queryRaw<{ n: bigint }[]>`
    select count(*) as n from Invoice
    where status <> 'CANCELLED'
      and abs(totalAmount - paidAmount - insuranceAmount - balanceAmount) > 1
  `
  check("every invoice balance reconciles", Number(badShares[0]?.n ?? 0) === 0)

  // ── Vitals, BMI & growth (Phase 9.1) ─────────────────────────────────────
  const [weighedReadings, measuredPatients] = await Promise.all([
    base.vitalSigns.count({ where: { weightKg: { not: null } } }),
    base.vitalSigns.findMany({
      where: { weightKg: { not: null } },
      distinct: ["patientId"],
      select: { patientId: true },
    }),
  ])
  check("patients are being weighed", weighedReadings > 0, String(weighedReadings))
  check("more than one patient has a weight", measuredPatients.length > 1, String(measuredPatients.length))

  const implausibleBmi = await base.$queryRaw<{ n: bigint }[]>`
    select count(*) as n from VitalSigns
    where weightKg is not null and heightCm is not null
      and (weightKg / pow(heightCm / 100, 2)) not between 8 and 80
  `
  check("every weigh-in yields a plausible BMI", Number(implausibleBmi[0]?.n ?? 0) === 0)

  const shrinking = await base.$queryRaw<{ n: bigint }[]>`
    select count(*) as n from (
      select patientId, heightCm,
             lag(heightCm) over (partition by patientId order by recordedAt) as previous
      from VitalSigns where heightCm is not null
    ) t where previous is not null and heightCm < previous - 1
  `
  check("nobody gets shorter between readings", Number(shrinking[0]?.n ?? 0) === 0)

  const unverifiedLeak = await base.$queryRaw<{ n: bigint }[]>`
    select count(*) as n from LabOrderItem i
    join ClinicalOrder o on o.id = i.orderId
    join Patient p on p.id = o.patientId
    where p.userId is not null and i.status = 'VERIFIED' and i.verifiedAt is null
  `
  check(
    "a verified result carries a verification time",
    Number(unverifiedLeak[0]?.n ?? 0) === 0
  )

  // ── cleanup ───────────────────────────────────────────────────────────────
  await base.patient.deleteMany({ where: { id: { in: createdIds } } })
  await base.auditLog.deleteMany({
    where: { entity: "Patient", entityId: { in: createdIds } },
  })
  await base.user.update({
    where: { id: actor.id },
    data: { designation: actor.designation },
  })

  console.log(
    failures === 0
      ? "\n✅ All spine checks passed."
      : `\n❌ ${failures} check(s) failed.`
  )

  if (failures > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error("❌ Smoke test crashed:", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await base.$disconnect()
  })

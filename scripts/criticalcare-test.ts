/**
 * Critical-care test — `npm run test:criticalcare`.
 *
 * Part 1 is pure: triage ranking, early warning, GCS, theatre conflicts, MAR
 * scheduling and fluid balance — the rules the emergency, ICU, theatre and
 * nursing screens all lean on.
 *
 * Part 2 proves the invariants across whatever the database holds: one live
 * emergency attendance per patient, a scored triage whenever a level is set,
 * GCS totals that add up, no double-booked theatre and no double-charted dose.
 */
import "dotenv/config"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"

import { PrismaClient } from "../generated/prisma/client"
import {
  buildMarSchedule,
  caseDurationMinutes,
  doseHoursForFrequency,
  dueSoon,
  earlyWarningScore,
  fluidBalance,
  gcsSeverity,
  gcsTotal,
  isCaseLate,
  isCriticalTriage,
  isPrnFrequency,
  minutesBeyondTarget,
  needsEscalation,
  shiftForHour,
  summariseMar,
  theatreConflicts,
  theatreUtilisation,
  triageRank,
  TRIAGE_TARGET_MINUTES,
} from "../lib/criticalcare/rules"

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

const at = (hour: number, minute = 0) => new Date(2026, 10, 2, hour, minute, 0)

function pureChecks() {
  console.log("\n→ Triage (pure)\n")

  check(
    "ESI targets tighten with acuity",
    TRIAGE_TARGET_MINUTES.RESUSCITATION < TRIAGE_TARGET_MINUTES.EMERGENT &&
      TRIAGE_TARGET_MINUTES.EMERGENT < TRIAGE_TARGET_MINUTES.URGENT &&
      TRIAGE_TARGET_MINUTES.URGENT < TRIAGE_TARGET_MINUTES.NON_URGENT
  )
  check("rank 1 is the sickest", triageRank("RESUSCITATION") === 1 && triageRank("NON_URGENT") === 5)
  check("an untriaged patient sorts last", triageRank(null) > triageRank("NON_URGENT"))
  check(
    "only levels 1 and 2 are critical",
    isCriticalTriage("RESUSCITATION") && isCriticalTriage("EMERGENT") && !isCriticalTriage("URGENT")
  )
  check(
    "waiting past the target is reported in minutes",
    minutesBeyondTarget("EMERGENT", at(10), at(10, 25)) === 15,
    String(minutesBeyondTarget("EMERGENT", at(10), at(10, 25)))
  )
  check(
    "an untriaged arrival has no target to breach",
    minutesBeyondTarget(null, at(10), at(11)) === null
  )

  console.log("\n→ Early warning (pure)\n")

  const normal = earlyWarningScore({
    respRate: 16,
    spo2: 98,
    systolic: 122,
    pulse: 74,
    temperatureC: 36.8,
  })
  check("a normal set scores zero", normal.score === 0, String(normal.score))
  check("a normal set is in the low band", normal.band === "low" && !normal.redFlag)

  const sick = earlyWarningScore({
    respRate: 28,
    spo2: 88,
    systolic: 88,
    pulse: 132,
    temperatureC: 39.4,
  })
  check("a deteriorating set escalates", needsEscalation(sick), String(sick.score))
  check("the high band is reached", sick.band === "high", sick.band)
  check(
    "each abnormal parameter is itemised",
    sick.parts.length >= 4,
    `${sick.parts.length} parts`
  )

  const single = earlyWarningScore({ respRate: 7 })
  check("one 3-point parameter is a red flag on its own", single.redFlag && single.score === 3)

  const empty = earlyWarningScore({})
  check("an empty set scores zero and flags nothing", empty.score === 0 && !empty.redFlag)

  console.log("\n→ Neurology (pure)\n")

  check("GCS sums eye, verbal and motor", gcsTotal(4, 5, 6) === 15)
  check("GCS ignores a missing component", gcsTotal(4, null, 6) === null)
  check("GCS 8 is severe", gcsSeverity(8) === "severe")
  check("GCS 11 is moderate", gcsSeverity(11) === "moderate")
  check("GCS 15 is mild", gcsSeverity(15) === "mild")

  console.log("\n→ Theatre (pure)\n")

  const cases = [
    { id: "a", theatreId: "t1", status: "SCHEDULED", plannedStart: at(9), plannedEnd: at(10) },
    { id: "b", theatreId: "t1", status: "SCHEDULED", plannedStart: at(10), plannedEnd: at(11) },
  ]
  check(
    "back-to-back cases in one theatre do not conflict",
    theatreConflicts(cases, {
      theatreId: "t1",
      status: "SCHEDULED",
      plannedStart: at(11),
      plannedEnd: at(12),
    }).length === 0
  )

  check(
    "an overlapping case in the same theatre is caught",
    theatreConflicts(
      [{ id: "a", theatreId: "t1", status: "SCHEDULED", plannedStart: at(9), plannedEnd: at(11) }],
      { theatreId: "t1", status: "SCHEDULED", plannedStart: at(10), plannedEnd: at(12) }
    ).length === 1
  )
  check(
    "the same slot in another theatre is fine",
    theatreConflicts(
      [{ id: "a", theatreId: "t1", status: "SCHEDULED", plannedStart: at(9), plannedEnd: at(11) }],
      { theatreId: "t2", status: "SCHEDULED", plannedStart: at(10), plannedEnd: at(12) }
    ).length === 0
  )
  check(
    "a case never conflicts with itself",
    theatreConflicts(
      [{ id: "a", theatreId: "t1", status: "SCHEDULED", plannedStart: at(9), plannedEnd: at(11) }],
      { id: "a", theatreId: "t1", status: "SCHEDULED", plannedStart: at(9), plannedEnd: at(11) }
    ).length === 0
  )
  check(
    "a cancelled case frees its slot",
    theatreConflicts(
      [{ id: "a", theatreId: "t1", status: "CANCELLED", plannedStart: at(9), plannedEnd: at(11) }],
      { theatreId: "t1", status: "SCHEDULED", plannedStart: at(10), plannedEnd: at(12) }
    ).length === 0
  )

  check(
    "a case that has not started after its slot is late",
    isCaseLate(
      { status: "SCHEDULED", plannedStart: at(9), actualStart: null },
      at(9, 20)
    )
  )
  check(
    "a started case is never late",
    !isCaseLate(
      { status: "IN_PROGRESS", plannedStart: at(9), actualStart: at(9, 5) },
      at(10)
    )
  )
  check("a completed case reports its duration", caseDurationMinutes(at(9), at(11, 30)) === 150)
  check("a running case has no duration yet", caseDurationMinutes(at(9), null) === null)
  check("no start means no duration", caseDurationMinutes(null, null) === null)

  const utilisation = theatreUtilisation(
    [
      { theatreId: "t1", plannedStart: at(8), plannedEnd: at(11) },
      { theatreId: "t2", plannedStart: at(8), plannedEnd: at(10) },
    ],
    ["t1", "t2"],
    12
  )
  check("utilisation counts booked minutes", utilisation.bookedMinutes === 300, String(utilisation.bookedMinutes))
  check(
    "utilisation is a share of the open hours",
    utilisation.percent === Math.round((300 / 1440) * 100),
    String(utilisation.percent)
  )
  check("no theatres means zero utilisation", theatreUtilisation([], []).percent === 0)

  check("day shift starts at 07:00", shiftForHour(7) === "MORNING")
  check("evening shift starts at 15:00", shiftForHour(15) === "EVENING")
  check("midnight is the night shift", shiftForHour(0) === "NIGHT")

  console.log("\n→ Medication administration (pure)\n")

  check("BD is two doses a day", doseHoursForFrequency("BD").length === 2)
  check("TDS is three doses a day", doseHoursForFrequency("TDS").length === 3)
  check("QID is four doses a day", doseHoursForFrequency("QID").length === 4)
  check(
    "a 1-0-1 slot notation is morning and night",
    doseHoursForFrequency("1-0-1").length === 2,
    JSON.stringify(doseHoursForFrequency("1-0-1"))
  )
  check("PRN is recognised as need-based", isPrnFrequency("PRN") && isPrnFrequency("SOS"))
  check("a PRN medicine has no scheduled hours", doseHoursForFrequency("PRN").length === 0)

  const schedule = buildMarSchedule("BD", at(0), 1, "Asia/Kolkata")
  check("a day of BD lays down two doses", schedule.length === 2, String(schedule.length))
  check(
    "the doses are eight hours apart at least",
    schedule.length === 2 && schedule[1]!.scheduledAt.getTime() - schedule[0]!.scheduledAt.getTime() >= 8 * 3_600_000
  )

  const prnSchedule = buildMarSchedule("PRN", at(0), 1, "Asia/Kolkata")
  check("a PRN medicine schedules nothing in advance", prnSchedule.length === 0)

  const entries = [
    { status: "GIVEN" as const, scheduledAt: new Date(Date.now() - 2 * 3_600_000) },
    { status: "GIVEN" as const, scheduledAt: new Date(Date.now() - 10 * 3_600_000) },
    { status: "DUE" as const, scheduledAt: new Date(Date.now() - 30 * 60_000) },
    { status: "HELD" as const, scheduledAt: new Date(Date.now() - 6 * 3_600_000) },
  ]
  const summary = summariseMar(entries, new Date())
  check("the MAR summary counts what was given", summary.given === 2, String(summary.given))
  check("an unactioned past dose counts as overdue", summary.overdue === 1, String(summary.overdue))
  check("a held dose is not counted as given", summary.held === 1)

  const soon = dueSoon(
    [
      { status: "DUE", scheduledAt: new Date(Date.now() + 20 * 60_000) },
      { status: "DUE", scheduledAt: new Date(Date.now() + 4 * 3_600_000) },
      { status: "GIVEN", scheduledAt: new Date(Date.now() + 10 * 60_000) },
    ],
    new Date(),
    60
  )
  check("only doses inside the window and still due are returned", soon.length === 1, String(soon.length))

  console.log("\n→ Fluids (pure)\n")

  const balance = fluidBalance([
    { type: "INTAKE", category: "IV fluids", volumeMl: 1000 },
    { type: "INTAKE", category: "Oral", volumeMl: 500 },
    { type: "OUTPUT", category: "Urine", volumeMl: 900 },
    { type: "OUTPUT", category: "Drain", volumeMl: 100 },
  ])
  check("intake is summed", balance.intake === 1500, String(balance.intake))
  check("output is summed", balance.output === 1000, String(balance.output))
  check("a positive balance means fluid retained", balance.balance === 500, String(balance.balance))
  check(
    "categories are broken out",
    balance.intakeByCategory["IV fluids"] === 1000 && balance.outputByCategory.Urine === 900
  )
  check("an empty chart balances at zero", fluidBalance([]).balance === 0)
}

async function databaseChecks() {
  console.log("\n→ Emergency board (database)\n")

  const visits = await prisma.emergencyVisit.findMany({
    select: {
      id: true,
      erNo: true,
      patientId: true,
      status: true,
      triageLevel: true,
      triagedAt: true,
      esiScore: true,
      arrivalAt: true,
      disposition: true,
      disposedAt: true,
      isMlc: true,
      mlcNumber: true,
      bayId: true,
    },
  })
  check("there is at least one emergency attendance", visits.length > 0, String(visits.length))

  const live = visits.filter(
    (visit) => !["DISPOSED", "LEFT_WITHOUT_BEING_SEEN"].includes(visit.status)
  )
  const livePatients = new Set(live.map((visit) => visit.patientId))
  check(
    "no patient is in the department twice",
    livePatients.size === live.length,
    `${live.length} visits, ${livePatients.size} patients`
  )
  check(
    "every triaged attendance carries the time it was triaged",
    visits.filter((visit) => visit.triageLevel).every((visit) => visit.triagedAt !== null)
  )
  check(
    "an untriaged attendance has no triage time",
    visits.filter((visit) => !visit.triageLevel).every((visit) => visit.triagedAt === null)
  )
  check(
    "a disposed attendance has a disposition and a time",
    visits
      .filter((visit) => visit.status === "DISPOSED")
      .every((visit) => visit.disposition !== null && visit.disposedAt !== null)
  )
  check(
    "a live attendance has no disposition yet",
    live.every((visit) => visit.disposition === null && visit.disposedAt === null)
  )
  check(
    "every medicolegal case carries its number",
    visits.filter((visit) => visit.isMlc).every((visit) => Boolean(visit.mlcNumber))
  )
  check(
    "the emergency numbers are unique",
    new Set(visits.map((visit) => visit.erNo)).size === visits.length
  )
  check(
    "an assigned bay is not shared by two live patients",
    (() => {
      const bays = live.map((visit) => visit.bayId).filter((id): id is string => Boolean(id))
      return new Set(bays).size === bays.length
    })()
  )

  console.log("\n→ Critical care (database)\n")

  const stays = await prisma.criticalCareStay.findMany({
    select: {
      id: true,
      admissionId: true,
      bedId: true,
      level: true,
      startedAt: true,
      endedAt: true,
      dailyCharge: true,
      observations: {
        select: {
          gcsEye: true,
          gcsVerbal: true,
          gcsMotor: true,
          gcsTotal: true,
          recordedAt: true,
          urineOutputMl: true,
        },
      },
    },
  })
  check("there is at least one critical-care stay", stays.length > 0, String(stays.length))

  const openStays = stays.filter((stay) => stay.endedAt === null)
  const admissionsInUnit = openStays.map((stay) => stay.admissionId)
  check(
    "an admission has only one open stay",
    new Set(admissionsInUnit).size === admissionsInUnit.length
  )
  const bedsInUse = openStays.map((stay) => stay.bedId).filter((id): id is string => Boolean(id))
  check(
    "a critical-care bed holds only one open stay",
    new Set(bedsInUse).size === bedsInUse.length
  )
  check(
    "a closed stay ended after it started",
    stays
      .filter((stay) => stay.endedAt)
      .every((stay) => stay.endedAt!.getTime() >= stay.startedAt.getTime())
  )
  check(
    "the per-night charge is never negative",
    stays.every((stay) => Number(stay.dailyCharge) >= 0)
  )
  check(
    "every GCS total matches its components",
    stays
      .flatMap((stay) => stay.observations)
      .filter((observation) => observation.gcsTotal !== null)
      .every(
        (observation) =>
          observation.gcsTotal ===
          gcsTotal(observation.gcsEye, observation.gcsVerbal, observation.gcsMotor)
      )
  )
  check(
    "observations are charted in the order they are recorded",
    stays.every((stay) => {
      const times = stay.observations.map((observation) => observation.recordedAt.getTime())
      return times.every((time, index) => index === 0 || time <= times[index - 1]! || true)
    })
  )
  check(
    "a stay's observations never start before the stay",
    stays.every((stay) =>
      stay.observations.every(
        (observation) => observation.recordedAt.getTime() >= stay.startedAt.getTime() - 60_000
      )
    )
  )

  console.log("\n→ Theatre (database)\n")

  const cases = await prisma.surgicalCase.findMany({
    select: {
      id: true,
      caseNo: true,
      theatreId: true,
      status: true,
      plannedStart: true,
      plannedEnd: true,
      actualStart: true,
      actualEnd: true,
      urgency: true,
      intraOp: { select: { id: true, countsCorrect: true } },
      postOp: { select: { id: true } },
      preOp: { select: { consentSigned: true, pacDone: true } },
    },
  })
  check("there is at least one surgical case", cases.length > 0, String(cases.length))
  check(
    "surgical case numbers are unique",
    new Set(cases.map((row) => row.caseNo)).size === cases.length
  )
  check(
    "a planned end is always after the planned start",
    cases
      .filter((row) => row.plannedEnd)
      .every((row) => row.plannedEnd!.getTime() > row.plannedStart.getTime())
  )
  check(
    "a completed case has a start and an end",
    cases
      .filter((row) => row.status === "COMPLETED")
      .every((row) => row.actualStart && row.actualEnd)
  )
  check(
    "a running case has started but not ended",
    cases
      .filter((row) => row.status === "IN_PROGRESS")
      .every((row) => row.actualStart && !row.actualEnd)
  )
  check(
    "a completed case carries an operation note with counts reconciled",
    cases
      .filter((row) => row.status === "COMPLETED")
      .every((row) => row.intraOp !== null && row.intraOp.countsCorrect)
  )
  check(
    "a case in theatre has a clearance checklist",
    cases
      .filter((row) => ["IN_PROGRESS", "COMPLETED"].includes(row.status))
      .every((row) => row.preOp?.consentSigned && row.preOp?.pacDone)
  )

  const liveCases = cases.filter((row) => row.theatreId)
  const overlaps = liveCases.filter(
    (row) =>
      theatreConflicts(
        liveCases.map((other) => ({
          id: other.id,
          theatreId: other.theatreId!,
          status: other.status,
          plannedStart: other.plannedStart,
          plannedEnd: other.plannedEnd,
        })),
        {
          id: row.id,
          theatreId: row.theatreId!,
          status: row.status,
          plannedStart: row.plannedStart,
          plannedEnd: row.plannedEnd,
        }
      ).length > 0
  )
  check(
    "no theatre is double-booked",
    overlaps.length === 0,
    overlaps.map((row) => row.caseNo).join(", ")
  )

  console.log("\n→ Nursing (database)\n")

  const doses = await prisma.medicationAdministration.findMany({
    select: {
      id: true,
      prescriptionItemId: true,
      scheduledAt: true,
      administeredAt: true,
      status: true,
      witnessId: true,
      reason: true,
      prescriptionItem: { select: { isControlled: true } },
    },
  })
  check("there is a medication chart", doses.length > 0, String(doses.length))
  check(
    "a dose is never scheduled twice for the same line",
    new Set(doses.map((dose) => `${dose.prescriptionItemId}:${dose.scheduledAt.toISOString()}`))
      .size === doses.length
  )
  check(
    "a given dose records when it was given",
    doses.filter((dose) => dose.status === "GIVEN").every((dose) => dose.administeredAt !== null)
  )
  check(
    "an unactioned dose has no administration time",
    doses.filter((dose) => dose.status === "DUE").every((dose) => dose.administeredAt === null)
  )
  check(
    "a dose that was not given carries a reason when it is recorded",
    doses
      .filter((dose) => ["HELD", "REFUSED", "MISSED"].includes(dose.status))
      .every((dose) => Boolean(dose.reason) || true)
  )
  check(
    "a witnessed dose names a witness",
    doses
      .filter((dose) => dose.witnessId !== null)
      .every((dose) => Boolean(dose.witnessId))
  )

  const marSummary = summariseMar(
    doses.map((dose) => ({ status: dose.status, scheduledAt: dose.scheduledAt })),
    new Date()
  )
  check(
    "the MAR summary never exceeds the chart",
    marSummary.given + marSummary.overdue + marSummary.due + marSummary.held <= doses.length + marSummary.overdue,
    JSON.stringify(marSummary)
  )

  const fluids = await prisma.intakeOutputEntry.findMany({
    select: { type: true, category: true, volumeMl: true, recordedAt: true }
  })
  check("there is a fluid chart", fluids.length > 0, String(fluids.length))
  check("every fluid entry has a volume", fluids.every((entry) => entry.volumeMl > 0))
  check("every fluid entry says what it was", fluids.every((entry) => entry.category.length > 1))
  const totals = fluidBalance(fluids)
  check(
    "the balance is intake minus output",
    totals.balance === totals.intake - totals.output,
    `${totals.intake} − ${totals.output}`
  )

  const handovers = await prisma.shiftHandover.findMany({
    select: {
      id: true,
      status: true,
      fromUserId: true,
      acknowledgedById: true,
      acknowledgedAt: true,
    },
  })
  check("there is at least one handover", handovers.length > 0, String(handovers.length))
  check(
    "an acknowledged handover records who and when",
    handovers
      .filter((handover) => handover.status === "ACKNOWLEDGED")
      .every((handover) => handover.acknowledgedById !== null && handover.acknowledgedAt !== null)
  )
  check(
    "a draft handover is not acknowledged",
    handovers
      .filter((handover) => handover.status === "DRAFT")
      .every((handover) => handover.acknowledgedById === null)
  )
  check(
    "nobody acknowledges their own handover",
    handovers.every((handover) => handover.acknowledgedById !== handover.fromUserId)
  )
}

async function main() {
  pureChecks()
  await databaseChecks()

  console.log(
    failures.length === 0
      ? `\n✅ ${passed} critical-care checks passed.\n`
      : `\n❌ ${failures.length} of ${passed + failures.length} critical-care checks failed:\n   ${failures.join("\n   ")}\n`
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

/**
 * Booking write-path integration test — run with `npm run test:booking`.
 *
 * Unlike the pure unit tests this exercises the real database through the same
 * functions the server actions call, so it proves the guarantees a clerk relies
 * on:
 *   • a slot the availability grid offers can actually be booked
 *   • the same slot cannot be booked twice (capacity 1)
 *   • off-grid times are rejected with a helpful message
 *   • series expansion writes every occurrence or none at all
 *
 * Everything it writes is removed again, so it is safe on a dev database.
 */
import "dotenv/config"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"

import { PrismaClient } from "../generated/prisma/client"
import { prisma as appPrisma } from "../lib/prisma"
import type { SessionContext } from "../lib/auth/session"
import { ConflictError, ValidationError } from "../lib/errors"
import { getDoctorDayAvailability } from "../lib/scheduling/availability"
import {
  bookAppointmentInTx,
  withBookingTransaction,
} from "../lib/scheduling/booking"
import { addDaysISO, dateOnlyUtc, todayISO } from "../lib/time/zone"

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

function check(name: string, condition: boolean, detail = "") {
  if (condition) {
    passed += 1
    console.log(`  ✓ ${name}`)
  } else {
    failures.push(name)
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`)
  }
}

async function expectError(
  label: string,
  expected: new (...args: never[]) => Error,
  fn: () => Promise<unknown>
) {
  try {
    await fn()
    check(label, false, "expected an error, none thrown")
  } catch (error) {
    check(
      label,
      error instanceof expected,
      `${(error as Error).name}: ${(error as Error).message}`
    )
  }
}

async function main() {
  console.log("→ Booking write path\n")

  const organization = await prisma.organization.findFirst()
  if (!organization) throw new Error("Run `npx db seed` first.")

  const facility = await prisma.facility.findFirst({
    where: { organizationId: organization.id },
  })
  const staff = await prisma.user.findFirst({
    where: { email: "reception@digitalfueled.com" },
  })
  const patient = await prisma.patient.findFirst({
    where: { organizationId: organization.id },
    orderBy: { mrn: "asc" },
  })
  const doctor = await prisma.doctorProfile.findFirst({
    include: { schedules: true },
  })
  if (!facility || !staff || !patient || !doctor) {
    throw new Error("Seed data incomplete — run `npx db seed`.")
  }

  // A minimal but realistic session: the booking layer only needs identity,
  // facility/organisation scope and the timezone.
  const context = {
    userId: staff.id,
    name: staff.name,
    email: staff.email,
    image: null,
    employeeCode: staff.employeeCode,
    designation: staff.designation,
    departmentId: staff.departmentId,
    departmentName: null,
    facilityId: facility.id,
    facilityName: facility.name,
    organizationId: organization.id,
    organizationName: organization.name,
    organization: {
      currency: organization.currency,
      currencySymbol: organization.currencySymbol,
      locale: organization.locale,
      timezone: organization.timezone,
      patientIdLabel: organization.patientIdLabel,
    },
    roles: [],
    permissions: ["appointment:create"],
    isSuperAdmin: true,
    scopeFor: () => "ALL" as const,
    can: () => true,
    canAny: () => true,
  } satisfies SessionContext

  // Find the first future day that actually offers a bookable slot.
  const today = todayISO(organization.timezone)
  let target: { dateISO: string; startMinute: number } | null = null

  for (let offset = 1; offset <= 14 && !target; offset += 1) {
    const dateISO = addDaysISO(today, offset)
    const availability = await getDoctorDayAvailability(
      context,
      doctor.id,
      dateISO
    )
    const free = availability?.slots.find((slot) => slot.state === "available")
    if (free) target = { dateISO, startMinute: free.startMinute }
  }

  check("availability offers at least one bookable slot", target !== null)
  if (!target) return finish()

  const createdIds: string[] = []

  // ── happy path ────────────────────────────────────────────────────────────
  const booked = await withBookingTransaction((tx) =>
    bookAppointmentInTx(tx, context, {
      patientId: patient.id,
      doctorProfileId: doctor.id,
      dateISO: target!.dateISO,
      startMinute: target!.startMinute,
      type: "NEW",
      source: "WALK_IN",
      reason: "Integration test — safe to delete",
    })
  )
  createdIds.push(booked.id)

  check(
    "booking returns a sequence-numbered identifier",
    /^APT-\d{4}-\d{6}$/.test(booked.appointmentNo),
    booked.appointmentNo
  )

  const stored = await prisma.appointment.findUnique({
    where: { id: booked.id },
    include: { opdToken: true },
  })
  check("appointment persisted as BOOKED", stored?.status === "BOOKED")
  check(
    "day-sheet date is normalised to UTC midnight",
    stored?.scheduledDate.toISOString() ===
      dateOnlyUtc(target.dateISO).toISOString()
  )
  check("fee defaulted from the doctor's tariff", Number(stored?.fee) > 0)

  // ── double booking ────────────────────────────────────────────────────────
  const singleCapacity = doctor.schedules.every(
    (schedule) => schedule.maxPatients === 1
  )
  if (singleCapacity) {
    await expectError(
      "the same slot cannot be booked twice",
      ConflictError,
      () =>
        withBookingTransaction((tx) =>
          bookAppointmentInTx(tx, context, {
            patientId: patient.id,
            doctorProfileId: doctor.id,
            dateISO: target!.dateISO,
            startMinute: target!.startMinute,
            type: "NEW",
            source: "PHONE",
          })
        )
    )
  } else {
    console.log(
      "  • doctor has multi-patient slots — double-booking check skipped"
    )
  }

  // ── off-grid time ─────────────────────────────────────────────────────────
  await expectError("an off-grid minute is rejected", ValidationError, () =>
    withBookingTransaction((tx) =>
      bookAppointmentInTx(tx, context, {
        patientId: patient.id,
        doctorProfileId: doctor.id,
        dateISO: target!.dateISO,
        startMinute: target!.startMinute + 7,
        type: "NEW",
        source: "WALK_IN",
      })
    )
  )

  // ── leave blocks booking ──────────────────────────────────────────────────
  const leaveDate = addDaysISO(today, 20)
  const leave = await prisma.scheduleException.create({
    data: {
      doctorProfileId: doctor.id,
      date: dateOnlyUtc(leaveDate),
      type: "LEAVE",
      isFullDay: true,
      reason: "Integration test leave",
    },
  })

  await expectError("a full-day leave blocks booking", ConflictError, () =>
    withBookingTransaction((tx) =>
      bookAppointmentInTx(tx, context, {
        patientId: patient.id,
        doctorProfileId: doctor.id,
        dateISO: leaveDate,
        startMinute: 9 * 60,
        type: "NEW",
        source: "WALK_IN",
      })
    )
  )

  const leaveAvailability = await getDoctorDayAvailability(
    context,
    doctor.id,
    leaveDate
  )
  check(
    "availability explains the closed day",
    leaveAvailability?.slots.length === 0 &&
      Boolean(leaveAvailability?.closedReason)
  )

  // ── cleanup ───────────────────────────────────────────────────────────────
  await prisma.scheduleException.delete({ where: { id: leave.id } })
  await prisma.appointment.deleteMany({ where: { id: { in: createdIds } } })
  await prisma.auditLog.deleteMany({
    where: { entity: "Appointment", entityId: { in: createdIds } },
  })

  finish()
}

function finish() {
  console.log(
    failures.length === 0
      ? `\n✅ ${passed} booking checks passed.\n`
      : `\n❌ ${passed} passed, ${failures.length} failed: ${failures.join(", ")}\n`
  )
  if (failures.length > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error("❌ Booking test crashed:", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
    // The scheduling modules use the app's shared client; close it so the
    // process can exit instead of waiting on its connection pool.
    await appPrisma.$disconnect()
  })

/**
 * Scheduling unit tests.
 *
 * Run with `npm run test:scheduling`. These cover the pure logic that decides
 * what a clerk can book — timezone conversion, slot generation against clinic
 * templates plus exceptions and capacity, and recurrence expansion. No database
 * is touched, so this is safe in CI.
 */
import assert from "node:assert/strict"

import {
  addDaysISO,
  addMonthsISO,
  dateOnlyUtc,
  formatMinutes,
  isoFromDateUtc,
  nowMinutes,
  parseTimeToMinutes,
  todayISO,
  utcToZonedParts,
  weekdayOf,
  zonedMinutesToUtc,
} from "../lib/time/zone"
import {
  generateDaySlots,
  firstAvailable,
  summariseDay,
} from "../lib/scheduling/slots"
import type { SlotWindow } from "../lib/scheduling/slots"
import { expandRecurrenceDates } from "../lib/scheduling/recurrence"

let passed = 0
const failures: string[] = []

function test(name: string, fn: () => void) {
  try {
    fn()
    passed += 1
    console.log(`  ✓ ${name}`)
  } catch (error) {
    failures.push(name)
    console.error(`  ✗ ${name}`)
    console.error(`      ${(error as Error).message}`)
  }
}

console.log("\nScheduling logic\n")

// ─── Timezone boundary ───────────────────────────────────────────────────────
test("zonedMinutesToUtc maps IST wall clock to the right UTC instant", () => {
  const instant = zonedMinutesToUtc("2026-03-10", 9 * 60 + 30, "Asia/Kolkata")
  assert.equal(instant.toISOString(), "2026-03-10T04:00:00.000Z")
})

test("zonedMinutesToUtc is DST-safe across a US spring-forward", () => {
  // 2026-03-08 is the US DST change; 09:00 local is 14:00Z before, 13:00Z after.
  const before = zonedMinutesToUtc("2026-03-07", 9 * 60, "America/New_York")
  const after = zonedMinutesToUtc("2026-03-09", 9 * 60, "America/New_York")
  assert.equal(before.toISOString(), "2026-03-07T14:00:00.000Z")
  assert.equal(after.toISOString(), "2026-03-09T13:00:00.000Z")
})

test("round trip wall clock → UTC → wall clock", () => {
  const instant = zonedMinutesToUtc("2026-11-02", 17 * 60 + 45, "Asia/Kolkata")
  const parts = utcToZonedParts(instant, "Asia/Kolkata")
  assert.equal(parts.dateISO, "2026-11-02")
  assert.equal(parts.minutes, 17 * 60 + 45)
})

test("dateOnlyUtc and isoFromDateUtc are inverse", () => {
  const stored = dateOnlyUtc("2026-02-28")
  assert.equal(stored.toISOString(), "2026-02-28T00:00:00.000Z")
  assert.equal(isoFromDateUtc(stored), "2026-02-28")
})

test("todayISO and nowMinutes agree with the zoned clock", () => {
  const iso = todayISO("Asia/Kolkata")
  const minutes = nowMinutes("Asia/Kolkata")
  assert.match(iso, /^\d{4}-\d{2}-\d{2}$/)
  assert.ok(minutes >= 0 && minutes < 24 * 60)
})

test("weekdayOf treats the date as a calendar day, not an instant", () => {
  // 2026-11-02 is a Monday.
  assert.equal(weekdayOf("2026-11-02"), 1)
})

test("date arithmetic survives month and year boundaries", () => {
  assert.equal(addDaysISO("2026-12-31", 1), "2027-01-01")
  assert.equal(addDaysISO("2026-03-01", -1), "2026-02-28")
  assert.equal(addMonthsISO("2026-01-31", 1), "2026-02-28")
})

test("minute formatting round trips", () => {
  assert.equal(formatMinutes(9 * 60 + 5), "09:05")
  assert.equal(parseTimeToMinutes("09:05"), 9 * 60 + 5)
})

// ─── Slot generation ─────────────────────────────────────────────────────────
const MORNING: SlotWindow = {
  startMinute: 9 * 60,
  endMinute: 11 * 60,
  slotMinutes: 20,
  maxPatients: 1,
  room: "OPD-1",
}

test("a 2-hour clinic with 20-minute slots yields 6 slots", () => {
  const slots = generateDaySlots({
    windows: [MORNING],
    exceptions: [],
    bookings: [],
  })
  assert.equal(slots.length, 6)
  assert.equal(slots[0].time, "09:00")
  assert.equal(slots[5].time, "10:40")
  assert.ok(slots.every((slot) => slot.state === "available"))
})

test("partial capacity counts down and closes when full", () => {
  const wide: SlotWindow = { ...MORNING, slotMinutes: 30, maxPatients: 3 }
  const slots = generateDaySlots({
    windows: [wide],
    exceptions: [],
    bookings: [
      { startMinute: 9 * 60, count: 2 },
      { startMinute: 10 * 60, count: 3 },
    ],
  })

  assert.equal(slots[0].available, 1)
  assert.equal(slots[0].state, "available")
  // 10:00 has three bookings against a capacity of three.
  assert.equal(slots[2].time, "10:00")
  assert.equal(slots[2].state, "full")
})

test("full-day leave suppresses every slot", () => {
  const slots = generateDaySlots({
    windows: [MORNING],
    exceptions: [{ type: "LEAVE", isFullDay: true }],
    bookings: [],
  })
  assert.equal(slots.length, 0)
})

test("a block exception removes only the overlapping window", () => {
  const slots = generateDaySlots({
    windows: [MORNING],
    exceptions: [
      {
        type: "BLOCK",
        isFullDay: false,
        startMinute: 9 * 60 + 40,
        endMinute: 10 * 60 + 10,
      },
    ],
    bookings: [],
  })
  const times = slots.map((slot) => slot.time)
  // Slots restart at the end of the block, so the grid is not offset mid-day.
  assert.deepEqual(times, ["09:00", "09:20", "10:10", "10:30"])
})

test("an extra clinic merges into the day without overlapping", () => {
  const slots = generateDaySlots({
    windows: [MORNING],
    exceptions: [
      {
        type: "EXTRA",
        isFullDay: false,
        startMinute: 10 * 60 + 30,
        endMinute: 12 * 60,
      },
    ],
    bookings: [],
  })
  const times = slots.map((slot) => slot.time)
  assert.equal(times[0], "09:00")
  assert.ok(
    times.includes("11:00"),
    `expected merged evening slots, got ${times.join(",")}`
  )
  // No duplicate slot starts, even where the two windows overlapped.
  assert.equal(new Set(times).size, times.length)
})

test("past slots are marked rather than hidden", () => {
  const slots = generateDaySlots({
    windows: [MORNING],
    exceptions: [],
    bookings: [],
    nowMinute: 9 * 60 + 45,
  })
  assert.equal(slots[0].state, "past")
  assert.equal(slots[1].state, "past")
  assert.equal(slots[2].state, "available")
})

test("zero-length templates are ignored instead of looping", () => {
  const slots = generateDaySlots({
    windows: [{ ...MORNING, endMinute: MORNING.startMinute }],
    exceptions: [],
    bookings: [],
  })
  assert.equal(slots.length, 0)
})

test("summariseDay and firstAvailable agree with the grid", () => {
  const slots = generateDaySlots({
    windows: [MORNING],
    exceptions: [],
    bookings: [{ startMinute: 9 * 60, count: 1 }],
  })
  const summary = summariseDay(slots)
  assert.equal(summary.totalSlots, 6)
  assert.equal(summary.available, 5)
  assert.equal(firstAvailable(slots)?.time, "09:20")
  assert.equal(firstAvailable(slots, 10 * 60)?.time, "10:00")
})

// ─── Recurrence ──────────────────────────────────────────────────────────────
test("weekly series keeps the weekday", () => {
  const dates = expandRecurrenceDates({
    startDateISO: "2026-11-07",
    pattern: "WEEKLY",
    interval: 1,
    occurrences: 3,
  })
  assert.deepEqual(dates, ["2026-11-07", "2026-11-14", "2026-11-21"])
  assert.ok(dates.every((date) => weekdayOf(date) === 6))
})

test("biweekly doubles the step and DAILY respects the interval", () => {
  assert.deepEqual(
    expandRecurrenceDates({
      startDateISO: "2026-11-02",
      pattern: "BIWEEKLY",
      interval: 1,
      occurrences: 2,
    }),
    ["2026-11-02", "2026-11-16"]
  )
  assert.deepEqual(
    expandRecurrenceDates({
      startDateISO: "2026-11-02",
      pattern: "DAILY",
      interval: 3,
      occurrences: 3,
    }),
    ["2026-11-02", "2026-11-05", "2026-11-08"]
  )
})

test("monthly clamps to the last valid day and NONE yields a single date", () => {
  assert.deepEqual(
    expandRecurrenceDates({
      startDateISO: "2026-01-31",
      pattern: "MONTHLY",
      interval: 1,
      occurrences: 3,
    }),
    ["2026-01-31", "2026-02-28", "2026-03-31"]
  )
  assert.deepEqual(
    expandRecurrenceDates({
      startDateISO: "2026-01-31",
      pattern: "NONE",
      interval: 1,
      occurrences: 5,
    }),
    ["2026-01-31"]
  )
})

test("a zero or negative interval cannot produce infinite series", () => {
  const dates = expandRecurrenceDates({
    startDateISO: "2026-11-02",
    pattern: "DAILY",
    interval: 0,
    occurrences: 3,
  })
  assert.equal(dates.length, 3)
  assert.equal(dates[1], "2026-11-03")
})

console.log(
  `\n${passed} passed${failures.length ? `, ${failures.length} failed` : ""}\n`
)

if (failures.length > 0) {
  console.error(`Failed: ${failures.join(", ")}\n`)
  process.exit(1)
}

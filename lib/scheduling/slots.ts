import { formatMinutes, formatMinutesLabel } from "@/lib/time/zone"

/**
 * Pure slot-generation engine.
 *
 * Deliberately free of Prisma, React and I/O: given a weekday template, the
 * day's exceptions and what is already booked, it returns the exact slot grid a
 * clerk should see. That makes the hard part of scheduling unit-testable — see
 * `scripts/scheduling-test.ts`.
 */

export interface SlotWindow {
  startMinute: number
  endMinute: number
  slotMinutes: number
  maxPatients: number
  room?: string | null
}

export type SlotException =
  | { type: "LEAVE"; isFullDay: true }
  | {
      type: "LEAVE" | "BLOCK" | "EXTRA"
      isFullDay: false
      startMinute: number
      endMinute: number
    }

export interface Booking {
  startMinute: number
  count: number
}

export type SlotState = "available" | "full" | "past"

export interface DaySlot {
  startMinute: number
  endMinute: number
  /** "09:30" */
  time: string
  /** "9:30 AM" */
  label: string
  capacity: number
  booked: number
  available: number
  state: SlotState
  room: string | null
}

const MINUTES_IN_DAY = 24 * 60

function subtractWindows(
  windows: SlotWindow[],
  block: { startMinute: number; endMinute: number }
): SlotWindow[] {
  const result: SlotWindow[] = []

  for (const window of windows) {
    const blockStart = Math.max(window.startMinute, block.startMinute)
    const blockEnd = Math.min(window.endMinute, block.endMinute)

    // No overlap — keep the window untouched.
    if (blockEnd <= blockStart) {
      result.push(window)
      continue
    }

    if (window.startMinute < blockStart) {
      result.push({ ...window, endMinute: blockStart })
    }
    if (blockEnd < window.endMinute) {
      result.push({ ...window, startMinute: blockEnd })
    }
  }

  return result.filter((window) => window.endMinute > window.startMinute)
}

export interface GenerateSlotsInput {
  windows: SlotWindow[]
  exceptions: SlotException[]
  bookings: Booking[]
  /** Wall-clock minutes now — only supplied when generating for today. */
  nowMinute?: number | null
  /**
   * The doctor's own slot length / capacity. Used for an EXTRA clinic on a day
   * that has no weekly template, so the extra session runs on the doctor's
   * cadence rather than an arbitrary 15-minute grid.
   */
  defaultSlotMinutes?: number
  defaultMaxPatients?: number
}

export function generateDaySlots({
  windows,
  exceptions,
  bookings,
  nowMinute = null,
  defaultSlotMinutes,
  defaultMaxPatients,
}: GenerateSlotsInput): DaySlot[] {
  const fullDayLeave = exceptions.some(
    (exception) => exception.type === "LEAVE" && exception.isFullDay
  )
  if (fullDayLeave) return []

  // Start from the weekday template plus any EXTRA clinics added for this day.
  let effective: SlotWindow[] = windows.filter(
    (window) => window.endMinute > window.startMinute
  )

  for (const exception of exceptions) {
    if (exception.type === "EXTRA" && !exception.isFullDay) {
      effective.push({
        startMinute: exception.startMinute,
        endMinute: exception.endMinute,
        slotMinutes: windows[0]?.slotMinutes ?? defaultSlotMinutes ?? 15,
        maxPatients: windows[0]?.maxPatients ?? defaultMaxPatients ?? 1,
      })
    }
    if (exception.type === "EXTRA" && exception.isFullDay) {
      effective.push({
        startMinute: 0,
        endMinute: MINUTES_IN_DAY,
        slotMinutes: windows[0]?.slotMinutes ?? defaultSlotMinutes ?? 15,
        maxPatients: windows[0]?.maxPatients ?? defaultMaxPatients ?? 1,
      })
    }
  }

  // Remove blocked windows.
  for (const exception of exceptions) {
    if (exception.type === "BLOCK") {
      effective = subtractWindows(effective, {
        startMinute: exception.isFullDay ? 0 : exception.startMinute,
        endMinute: exception.isFullDay ? MINUTES_IN_DAY : exception.endMinute,
      })
    }
    if (exception.type === "LEAVE" && !exception.isFullDay) {
      effective = subtractWindows(effective, {
        startMinute: exception.startMinute,
        endMinute: exception.endMinute,
      })
    }
  }

  // Merge overlaps so a template and an EXTRA clinic can't double-book the grid.
  effective.sort((a, b) => a.startMinute - b.startMinute)
  const merged: SlotWindow[] = []
  for (const window of effective) {
    const previous = merged[merged.length - 1]
    if (previous && window.startMinute <= previous.endMinute) {
      previous.endMinute = Math.max(previous.endMinute, window.endMinute)
      previous.maxPatients = Math.max(previous.maxPatients, window.maxPatients)
    } else {
      merged.push({ ...window })
    }
  }

  const slots: DaySlot[] = []

  for (const window of merged) {
    const step = window.slotMinutes > 0 ? window.slotMinutes : 15

    for (
      let start = window.startMinute;
      start + step <= window.endMinute;
      start += step
    ) {
      const booked = bookings
        .filter((booking) => booking.startMinute === start)
        .reduce((total, booking) => total + booking.count, 0)

      const capacity = Math.max(1, window.maxPatients)
      const isPast = nowMinute !== null && start + step <= nowMinute

      slots.push({
        startMinute: start,
        endMinute: start + step,
        time: formatMinutes(start),
        label: formatMinutesLabel(start),
        capacity,
        booked,
        available: Math.max(0, capacity - booked),
        state: isPast ? "past" : booked >= capacity ? "full" : "available",
        room: window.room ?? null,
      })
    }
  }

  return slots
}

/**
 * Finds the first free slot at or after a given time — used to suggest the next
 * opening when a requested slot is taken.
 */
export function firstAvailable(
  slots: DaySlot[],
  fromMinute = 0
): DaySlot | null {
  return (
    slots.find(
      (slot) => slot.state === "available" && slot.startMinute >= fromMinute
    ) ?? null
  )
}

/** Summarises a day for headers and dashboards. */
export function summariseDay(slots: DaySlot[]) {
  return {
    totalSlots: slots.length,
    available: slots.filter((slot) => slot.state === "available").length,
    full: slots.filter((slot) => slot.state === "full").length,
    past: slots.filter((slot) => slot.state === "past").length,
    capacity: slots.reduce((total, slot) => total + slot.capacity, 0),
    booked: slots.reduce((total, slot) => total + slot.booked, 0),
  }
}

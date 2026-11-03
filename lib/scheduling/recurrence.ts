/**
 * Recurrence rules.
 *
 * Deliberately pure and dependency-free so both the booking transaction and the
 * UI preview expand a series to exactly the same dates.
 */
import { addDaysISO, addMonthsISO } from "@/lib/time/zone"

export type RecurrencePattern =
  "NONE" | "DAILY" | "WEEKLY" | "BIWEEKLY" | "MONTHLY"

export interface RecurrenceRule {
  startDateISO: string
  pattern: RecurrencePattern
  interval: number
  occurrences: number
}

/** Expands a recurrence rule into the list of dates a series occupies. */
export function expandRecurrenceDates(input: RecurrenceRule): string[] {
  if (input.pattern === "NONE") return [input.startDateISO]

  const dates: string[] = []
  const step = Math.max(1, input.interval)
  const occurrences = Math.max(0, Math.min(60, input.occurrences))

  for (let index = 0; index < occurrences; index += 1) {
    switch (input.pattern) {
      case "DAILY":
        dates.push(addDaysISO(input.startDateISO, index * step))
        break
      case "WEEKLY":
        dates.push(addDaysISO(input.startDateISO, index * 7 * step))
        break
      case "BIWEEKLY":
        dates.push(addDaysISO(input.startDateISO, index * 14 * step))
        break
      case "MONTHLY":
        dates.push(addMonthsISO(input.startDateISO, index * step))
        break
    }
  }

  return dates
}

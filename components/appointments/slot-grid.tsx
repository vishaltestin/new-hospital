"use client"

import { CalendarX2, Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"
import type { DaySlot } from "@/lib/scheduling/slots"

/**
 * Renders the doctor's slot grid for one day. State comes from the server's slot
 * engine, so what a clerk sees is exactly what the booking check will accept.
 */
export function SlotGrid({
  slots,
  selected,
  onSelect,
  isLoading,
  closedReason,
}: {
  slots: DaySlot[]
  selected: number | null
  onSelect: (slot: DaySlot) => void
  isLoading?: boolean
  closedReason?: string | null
}) {
  if (isLoading) {
    return (
      <div className="flex h-28 items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading availability…
      </div>
    )
  }

  if (slots.length === 0) {
    return (
      <div className="flex h-28 flex-col items-center justify-center gap-1.5 rounded-md border border-dashed text-sm text-muted-foreground">
        <CalendarX2 className="size-5 opacity-60" />
        {closedReason ?? "No slots available on this day."}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-5">
      {slots.map((slot) => {
        const disabled = slot.state !== "available"
        const isSelected = selected === slot.startMinute

        return (
          <button
            key={slot.startMinute}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(slot)}
            title={
              slot.state === "full"
                ? "Slot is full"
                : slot.state === "past"
                  ? "Time has passed"
                  : `${slot.available} of ${slot.capacity} available`
            }
            className={cn(
              "rounded-md border px-2 py-1.5 text-xs tabular-nums transition-colors",
              isSelected
                ? "border-primary bg-primary text-primary-foreground"
                : "hover:border-foreground/30 hover:bg-muted/60",
              disabled &&
                "cursor-not-allowed text-muted-foreground/60 line-through hover:border-border hover:bg-transparent"
            )}
          >
            {slot.time}
            {slot.capacity > 1 ? (
              <span className="ml-1 text-[10px] opacity-70">
                {slot.booked}/{slot.capacity}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

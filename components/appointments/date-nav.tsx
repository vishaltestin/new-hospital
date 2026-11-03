"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { addDaysISO, formatDateISO } from "@/lib/time/zone"

export function DateNav({
  dateISO,
  today,
  locale,
}: {
  dateISO: string
  today: string
  locale: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  function go(next: string) {
    const params = new URLSearchParams(searchParams.toString())
    params.set("date", next)
    params.delete("page")
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Previous day"
        onClick={() => go(addDaysISO(dateISO, -1))}
      >
        <ChevronLeft />
      </Button>
      <Input
        type="date"
        value={dateISO}
        onChange={(event) => event.target.value && go(event.target.value)}
        className="h-8 w-[150px]"
        aria-label="Appointment date"
      />
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Next day"
        onClick={() => go(addDaysISO(dateISO, 1))}
      >
        <ChevronRight />
      </Button>
      {dateISO !== today ? (
        <Button variant="ghost" size="sm" onClick={() => go(today)}>
          <CalendarDays /> Today
        </Button>
      ) : null}
      <span className="text-xs text-muted-foreground">
        {formatDateISO(dateISO, locale)}
      </span>
    </div>
  )
}

"use client"

import { useEffect, useState, useTransition } from "react"
import { Check, Loader2, Search, UserPlus, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { searchPatientsForBooking } from "@/lib/actions/appointments"
import { cn } from "@/lib/utils"

export interface PickedPatient {
  id: string
  mrn: string
  name: string
  phone: string | null
  dateOfBirth: string | null
}

/**
 * Type-ahead patient search backed by a server action. Deliberately does not
 * load a full patient list into the browser — with 100k patients that is both a
 * privacy problem and a performance one.
 */
export function PatientPicker({
  value,
  onChange,
  autoFocus,
}: {
  value: PickedPatient | null
  onChange: (patient: PickedPatient | null) => void
  autoFocus?: boolean
}) {
  const [query, setQuery] = useState("")
  const [search, setSearch] = useState<{
    term: string
    rows: PickedPatient[]
    error: string | null
  }>({ term: "", rows: [], error: null })
  const [isPending, startTransition] = useTransition()

  const term = query.trim()

  useEffect(() => {
    if (value || term.length < 2) return

    let cancelled = false
    const timer = setTimeout(() => {
      startTransition(async () => {
        const result = await searchPatientsForBooking({ q: term })
        if (cancelled) return
        setSearch({
          term,
          rows: result.ok ? result.data : [],
          error: result.ok ? null : result.error,
        })
      })
    }, 300)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [term, value])

  // Only ever render results that belong to the current search term.
  const results = search.term === term ? search.rows : []
  const error = search.term === term ? search.error : null

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border p-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{value.name}</p>
          <p className="font-mono text-xs text-muted-foreground">
            {value.mrn}
            {value.phone ? ` · ${value.phone}` : ""}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Clear patient"
          onClick={() => {
            onChange(null)
            setQuery("")
            setSearch({ term: "", rows: [], error: null })
          }}
        >
          <X />
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          autoFocus={autoFocus}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name, UHID or phone…"
          className="pl-8"
        />
        {isPending ? (
          <Loader2 className="absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
        ) : null}
      </div>

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      {query.trim().length >= 2 && !isPending && results.length === 0 ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-dashed p-2 text-xs text-muted-foreground">
          <span>No matching patient.</span>
          <Button asChild variant="ghost" size="sm">
            <a href="/patients/new" target="_blank" rel="noreferrer">
              <UserPlus /> Register
            </a>
          </Button>
        </div>
      ) : null}

      {results.length > 0 ? (
        <ul className="max-h-56 divide-y overflow-y-auto rounded-md border">
          {results.map((patient) => (
            <li key={patient.id}>
              <button
                type="button"
                onClick={() => onChange(patient)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-muted/60"
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm">{patient.name}</span>
                  <span className="block font-mono text-[11px] text-muted-foreground">
                    {patient.mrn}
                    {patient.phone ? ` · ${patient.phone}` : ""}
                  </span>
                </span>
                <Check className="size-3.5 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

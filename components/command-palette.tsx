"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  BedDouble,
  CalendarPlus,
  ClipboardPlus,
  Loader2,
  Siren,
  UserPlus,
  UserRound,
} from "lucide-react"

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command"
import { Command } from "@/components/ui/command"
import { globalSearch, type PatientHit } from "@/lib/actions/search"
import { visibleSections } from "@/lib/navigation"

const QUICK_ACTIONS = [
  {
    label: "Register a new patient",
    href: "/patients/new",
    icon: UserPlus,
    permission: "patient:create",
    keywords: "add new registration uhid",
  },
  {
    label: "Book an appointment",
    href: "/appointments/new",
    icon: CalendarPlus,
    permission: "appointment:create",
    keywords: "schedule booking slot",
  },
  {
    label: "Open the OPD queue",
    href: "/opd",
    icon: ClipboardPlus,
    permission: "opd:read",
    keywords: "token walk-in queue",
  },
  {
    label: "Admit a patient",
    href: "/ipd/new",
    icon: BedDouble,
    permission: "ipd:admit",
    keywords: "admission bed inpatient",
  },
  {
    label: "Emergency board",
    href: "/emergency",
    icon: Siren,
    permission: "emergency:read",
    keywords: "er triage casualty",
  },
]

export function CommandPalette({ permissions }: { permissions: string[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [searchResult, setSearchResult] = useState<{ term: string; rows: PatientHit[] }>({
    term: "",
    rows: [],
  })
  const [isSearching, startSearch] = useTransition()

  const can = (permission?: string) =>
    !permission || permissions.includes(permission)

  const sections = useMemo(
    () => visibleSections((permission) => !permission || permissions.includes(permission)),
    [permissions]
  )

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setOpen((value) => !value)
      }
      if (
        event.key === "/" &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement) &&
        !(event.target as HTMLElement | null)?.isContentEditable
      ) {
        event.preventDefault()
        setOpen(true)
      }
    }
    function onOpen() {
      setOpen(true)
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("df:open-command", onOpen)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("df:open-command", onOpen)
    }
  }, [])

  const term = query.trim()
  // Results are tagged with the term that produced them, so a slow response
  // for an earlier keystroke can never overwrite the current list.
  const patients = term.length >= 2 && searchResult.term === term ? searchResult.rows : []

  useEffect(() => {
    if (term.length < 2) return
    const handle = setTimeout(() => {
      startSearch(async () => {
        const result = await globalSearch({ q: term })
        if (result.ok) setSearchResult({ term, rows: result.data.patients })
      })
    }, 180)
    return () => clearTimeout(handle)
  }, [term])

  function go(href: string) {
    setOpen(false)
    setQuery("")
    router.push(href)
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value)
        if (!value) setQuery("")
      }}
      title="Search DigitalFueled"
      description="Find a patient, open a module or start a task"
      className="sm:max-w-xl"
    >
      <Command shouldFilter={true} loop>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder="Search patients by name, UHID or phone — or jump to a module"
        />
        <CommandList className="max-h-[min(60vh,440px)]">
          <CommandEmpty>
            {isSearching ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="size-3.5 animate-spin" /> Searching…
              </span>
            ) : (
              "No matches. Try a UHID like UH-2026-00012."
            )}
          </CommandEmpty>

          {patients.length > 0 ? (
            <CommandGroup heading="Patients">
              {patients.map((patient) => (
                <CommandItem
                  key={patient.id}
                  value={`patient ${patient.name} ${patient.mrn} ${patient.phone ?? ""} ${query}`}
                  onSelect={() => go(`/patients/${patient.id}`)}
                >
                  <span className="grid size-7 place-items-center rounded-full bg-brand-soft text-primary">
                    <UserRound className="size-3.5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium">{patient.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      <span className="font-mono">{patient.mrn}</span>
                      {patient.age !== null ? ` · ${patient.age} yrs` : ""}
                      {patient.gender ? ` · ${patient.gender.toLowerCase()}` : ""}
                      {patient.phone ? ` · ${patient.phone}` : ""}
                    </span>
                  </span>
                  <CommandShortcut>Open chart</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}

          <CommandGroup heading="Quick actions">
            {QUICK_ACTIONS.filter((action) => can(action.permission)).map(
              (action) => (
                <CommandItem
                  key={action.href}
                  value={`${action.label} ${action.keywords}`}
                  onSelect={() => go(action.href)}
                >
                  <action.icon className="text-primary" />
                  {action.label}
                </CommandItem>
              )
            )}
          </CommandGroup>

          <CommandSeparator />

          {sections.map((section) => (
            <CommandGroup key={section.label} heading={section.label}>
              {section.items.map((item) => (
                <CommandItem
                  key={item.href}
                  value={`${section.label} ${item.title} ${item.href}`}
                  onSelect={() => go(item.href)}
                >
                  <item.icon className="text-muted-foreground" />
                  {item.title}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
        <div className="flex items-center justify-between border-t px-3 py-2 text-[11px] text-muted-foreground">
          <span>
            <kbd className="font-mono">↑↓</kbd> navigate ·{" "}
            <kbd className="font-mono">↵</kbd> open ·{" "}
            <kbd className="font-mono">esc</kbd> close
          </span>
          <span className="hidden sm:inline">Patient lookups are audited</span>
        </div>
      </Command>
    </CommandDialog>
  )
}

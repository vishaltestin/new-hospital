"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ListChecks, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { FormErrorSummary } from "@/components/forms/field-error"
import { markAttendanceBulk } from "@/lib/actions/hr"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import {
  ATTENDANCE_STATUSES,
  ATTENDANCE_STATUS_LABELS,
  attendanceBulkSchema,
} from "@/lib/validation/hr"

type Status = (typeof ATTENDANCE_STATUSES)[number]
type Person = { employeeId: string; label: string; detail: string; shiftId: string | null }

/**
 * Marks everyone still unmarked for a day in one go — the usual start-of-shift
 * job — instead of opening a dialog per person. Punch times stay per person.
 */
export function BulkAttendanceDialog({ date, people }: { date: string; people: Person[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [status, setStatus] = useState<Status>("PRESENT")

  const everyone = useMemo(
    () => people.map((person) => ({ employeeId: person.employeeId, status, shiftId: person.shiftId })),
    [people, status]
  )
  const fm = useZodForm(attendanceBulkSchema, {
    defaultValues: { date, entries: everyone },
    scope: "full",
  })
  const [entries, setEntries] = useField(fm, "entries")
  const chosen = new Set(entries.map((entry) => entry.employeeId))

  const toggle = (person: Person, on: boolean) =>
    setEntries((current) =>
      on
        ? [...current, { employeeId: person.employeeId, status, shiftId: person.shiftId }]
        : current.filter((entry) => entry.employeeId !== person.employeeId)
    )

  const submit = fm.handleSubmit(() =>
    startTransition(async () => {
      const result = await markAttendanceBulk({
        date,
        entries: entries.map((entry) => ({ ...entry, status })),
      })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Attendance saved")
      setOpen(false)
      router.refresh()
    })
  )

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) fm.reset({ date, entries: everyone })
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" disabled={people.length === 0}>
          <ListChecks /> Mark unmarked ({people.length})
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Mark attendance for {date}</DialogTitle>
          <DialogDescription>
            Everyone without a record for the day. Untick anyone who should be marked individually.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label>Mark as</Label>
          <Select value={status} onValueChange={(value) => setStatus(value as Status)}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ATTENDANCE_STATUSES.map((value) => (
                <SelectItem key={value} value={value}>
                  {ATTENDANCE_STATUS_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">
            {chosen.size} of {people.length} selected
          </span>
          <span className="flex gap-1">
            <Button size="xs" variant="ghost" onClick={() => setEntries(everyone)}>
              Select all
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setEntries([])}>
              Clear
            </Button>
          </span>
        </div>
        <div className="max-h-72 divide-y overflow-y-auto rounded-md border">
          {people.map((person) => (
            <label
              key={person.employeeId}
              className="hover:bg-muted/50 flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm"
            >
              <Checkbox
                checked={chosen.has(person.employeeId)}
                onCheckedChange={(value) => toggle(person, value === true)}
              />
              <span className="min-w-0 flex-1 truncate">{person.label}</span>
              <span className="text-muted-foreground truncate text-xs">{person.detail}</span>
            </label>
          ))}
        </div>
        <FormErrorSummary control={fm.control} names={["entries", "date"]} />

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={isPending}>
            {isPending ? <Loader2 className="animate-spin" /> : <ListChecks />}
            Save {chosen.size} record{chosen.size === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

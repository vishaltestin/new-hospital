"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CalendarClock, Loader2 } from "lucide-react"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { FieldError } from "@/components/forms/field-error"
import { rescheduleSurgery } from "@/lib/actions/ot"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import { rescheduleSurgerySchema } from "@/lib/validation/criticalcare"

type TheatreOption = { id: string; code: string; name: string; isActive: boolean }

function localInput(iso: string) {
  const date = new Date(iso)
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Moves a scheduled case to another slot or theatre, with a conflict check. */
export function RescheduleSurgeryDialog({
  caseId,
  caseNo,
  plannedStartISO,
  estimatedMinutes,
  theatreId,
  theatres,
}: {
  caseId: string
  caseNo: string
  plannedStartISO: string
  estimatedMinutes: number | null
  theatreId: string | null
  theatres: TheatreOption[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  // Offered only after the server reports a clash, so overbooking is deliberate.
  const [conflict, setConflict] = useState<string | null>(null)
  const [allowConflict, setAllowConflict] = useState(false)

  const fm = useZodForm(rescheduleSurgerySchema, {
    defaultValues: {
      plannedStartISO: localInput(plannedStartISO),
      estimatedMinutes: String(estimatedMinutes ?? 60),
      theatreId: theatreId ?? "",
    },
  })
  const [start, setStart] = useField(fm, "plannedStartISO")
  const [minutes, setMinutes] = useField(fm, "estimatedMinutes")
  const [theatre, setTheatre] = useField(fm, "theatreId")

  const submit = fm.handleSubmit(() =>
    startTransition(async () => {
      const when = new Date(start)
      if (Number.isNaN(when.getTime())) {
        fm.setError("plannedStartISO", { message: "Pick a valid date and time" })
        return
      }
      const result = await rescheduleSurgery({
        caseId,
        plannedStartISO: when.toISOString(),
        estimatedMinutes: Number(minutes) || undefined,
        theatreId: theatre || null,
        allowConflict,
      })
      if (!result.ok) {
        if (result.code === "CONFLICT" && /booked/i.test(result.error)) {
          setConflict(result.error)
          return
        }
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? `${caseNo} rescheduled`)
      setOpen(false)
      setConflict(null)
      setAllowConflict(false)
      router.refresh()
    })
  )

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setConflict(null)
          setAllowConflict(false)
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="xs" variant="outline">
          <CalendarClock /> Reschedule
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reschedule {caseNo}</DialogTitle>
          <DialogDescription>
            The theatre list is checked for overlaps before the move is saved.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="reschedule-start">New start</Label>
            <Input
              id="reschedule-start"
              type="datetime-local"
              value={start}
              onChange={(event) => {
                setStart(event.target.value)
                setConflict(null)
              }}
            />
            <FieldError control={fm.control} name="plannedStartISO" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="reschedule-minutes">Duration (minutes)</Label>
              <Input
                id="reschedule-minutes"
                inputMode="numeric"
                value={minutes}
                onChange={(event) => setMinutes(event.target.value)}
              />
              <FieldError control={fm.control} name="estimatedMinutes" />
            </div>
            <div className="space-y-1.5">
              <Label>Theatre</Label>
              <Select
                value={theatre}
                onValueChange={(value) => {
                  setTheatre(value)
                  setConflict(null)
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose a theatre" />
                </SelectTrigger>
                <SelectContent>
                  {theatres
                    .filter((option) => option.isActive || option.id === theatreId)
                    .map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.code} · {option.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="theatreId" />
            </div>
          </div>
          {conflict ? (
            <div
              role="alert"
              className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:text-amber-200"
            >
              <p className="font-medium">{conflict}</p>
              <label className="mt-2 flex items-center gap-2">
                <Checkbox
                  checked={allowConflict}
                  onCheckedChange={(value) => setAllowConflict(value === true)}
                />
                Book it anyway — the overlap has been agreed with the theatre in-charge
              </label>
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={isPending || (Boolean(conflict) && !allowConflict)}>
            {isPending ? <Loader2 className="animate-spin" /> : <CalendarClock />}
            Save new time
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

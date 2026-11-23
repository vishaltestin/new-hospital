"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CalendarCheck, CalendarPlus, CalendarX, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import { getPublicSlots, type PublicSlot } from "@/lib/actions/public-booking"
import { bookPortalAppointment, cancelPortalAppointment } from "@/lib/actions/portal"
import { portalBookingSchema } from "@/lib/validation/public-booking"
import { cn } from "@/lib/utils"

export interface PortalDoctorOption {
  id: string
  name: string
  speciality: string | null
  departmentName: string | null
  consultationFee: number
  weekdays: number[]
  clinicDays: string
}

function dayChip(dateISO: string) {
  const date = new Date(`${dateISO}T00:00:00Z`)
  return {
    weekday: date.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }),
    day: date.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }),
  }
}

export function PortalBookDialog({
  doctors,
  days,
}: {
  doctors: PortalDoctorOption[]
  days: { dateISO: string; weekday: number }[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [loadingSlots, startSlots] = useTransition()
  const [slots, setSlots] = useState<PublicSlot[] | null>(null)
  const [closedReason, setClosedReason] = useState<string | null>(null)
  const [done, setDone] = useState<{ appointmentNo: string; when: string; doctor: string } | null>(null)

  const fm = useZodForm(portalBookingSchema, {
    defaultValues: { doctorProfileId: "", dateISO: "", startMinute: -1, reason: "" },
  })
  const [doctorId, setDoctorId] = useField(fm, "doctorProfileId")
  const [dateISO, setDateISO] = useField(fm, "dateISO")
  const [startMinute, setStartMinute] = useField(fm, "startMinute")
  const doctor = doctors.find((item) => item.id === doctorId)

  function loadSlots(forDoctor: string, forDate: string) {
    setSlots(null)
    setClosedReason(null)
    setStartMinute(-1)
    if (!forDoctor || !forDate) return
    startSlots(async () => {
      const result = await getPublicSlots({ doctorProfileId: forDoctor, dateISO: forDate })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setClosedReason(result.data.closedReason)
      setSlots(result.data.slots)
    })
  }

  function reset() {
    fm.reset({ doctorProfileId: "", dateISO: "", startMinute: -1, reason: "" })
    setSlots(null)
    setClosedReason(null)
    setDone(null)
  }

  function close() {
    setOpen(false)
    reset()
  }

  const submit = fm.handleSubmit((values) =>
    startTransition(async () => {
      const result = await bookPortalAppointment(values)
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        // The slot may have just gone; show the fresh picture.
        if (result.code === "CONFLICT") loadSlots(values.doctorProfileId, values.dateISO)
        return
      }
      setDone(result.data)
      toast.success(result.message ?? "Appointment booked")
      router.refresh()
    })
  )

  const openSlots = slots?.filter((slot) => slot.available) ?? []

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) reset()
      }}
    >
      <Button size="sm" onClick={() => setOpen(true)}>
        <CalendarPlus /> Book appointment
      </Button>
      <DialogContent className="min-w-0 sm:max-w-lg">
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CalendarCheck className="size-5 text-emerald-600" /> You&apos;re booked
              </DialogTitle>
              <DialogDescription>
                {done.doctor} · {done.when}
              </DialogDescription>
            </DialogHeader>
            <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
              Appointment number <span className="font-mono font-semibold" data-testid="portal-booked-no">{done.appointmentNo}</span>.
              Please arrive 15 minutes early with a photo ID. You can cancel here up to 2 hours before.
            </p>
            <DialogFooter>
              <Button onClick={close}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Book an appointment</DialogTitle>
              <DialogDescription>Choose a doctor, a day and a time. The fee is paid at the hospital.</DialogDescription>
            </DialogHeader>

            <div className="min-w-0 space-y-4">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="pb-doctor">Doctor</Label>
                <Select
                  value={doctorId}
                  onValueChange={(value) => {
                    setDoctorId(value)
                    const next = doctors.find((item) => item.id === value)
                    const stillOpen = next && days.find((day) => day.dateISO === dateISO && next.weekdays.includes(day.weekday))
                    if (!stillOpen) setDateISO("")
                    loadSlots(value, stillOpen ? dateISO : "")
                  }}
                >
                  <SelectTrigger id="pb-doctor" className="w-full min-w-0 [&>span]:truncate">
                    <SelectValue placeholder="Choose a doctor" />
                  </SelectTrigger>
                  <SelectContent>
                    {doctors.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name}
                        {item.speciality ? ` — ${item.speciality}` : item.departmentName ? ` — ${item.departmentName}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError control={fm.control} name="doctorProfileId" />
                {doctor ? (
                  <p className="text-[11px] text-muted-foreground">
                    {doctor.clinicDays} · consultation ₹{doctor.consultationFee.toLocaleString("en-IN")}
                  </p>
                ) : null}
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label>Day</Label>
                <div className="flex max-w-full min-w-0 gap-1.5 overflow-x-auto pb-1" role="radiogroup" aria-label="Day">
                  {days.map((day) => {
                    const sits = doctor ? doctor.weekdays.includes(day.weekday) : false
                    const chip = dayChip(day.dateISO)
                    const active = dateISO === day.dateISO
                    return (
                      <button
                        key={day.dateISO}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={`${chip.weekday} ${chip.day}`}
                        disabled={!sits}
                        onClick={() => {
                          setDateISO(day.dateISO)
                          loadSlots(doctorId, day.dateISO)
                        }}
                        className={cn(
                          "flex min-w-14 shrink-0 flex-col items-center rounded-lg border px-2 py-1.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                          active ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary/50"
                        )}
                      >
                        <span className="font-medium">{chip.weekday}</span>
                        <span className={active ? "" : "text-muted-foreground"}>{chip.day}</span>
                      </button>
                    )
                  })}
                </div>
                {!doctor ? <p className="text-[11px] text-muted-foreground">Choose a doctor to see the days they sit.</p> : null}
                <FieldError control={fm.control} name="dateISO" />
              </div>

              {dateISO && doctor ? (
                <div className="min-w-0 space-y-1.5">
                  <Label>Time</Label>
                  {loadingSlots ? (
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="size-3.5 animate-spin" /> Checking the diary…
                    </p>
                  ) : closedReason ? (
                    <p className="text-xs text-muted-foreground">{closedReason}</p>
                  ) : slots && openSlots.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Fully booked that day — try another day.</p>
                  ) : (
                    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-5" role="radiogroup" aria-label="Time">
                      {(slots ?? []).map((slot) => (
                        <button
                          key={slot.startMinute}
                          type="button"
                          role="radio"
                          aria-checked={startMinute === slot.startMinute}
                          disabled={!slot.available}
                          onClick={() => setStartMinute(slot.startMinute)}
                          className={cn(
                            "rounded-md border px-1.5 py-1.5 text-xs tabular-nums transition-colors disabled:cursor-not-allowed disabled:line-through disabled:opacity-35",
                            startMinute === slot.startMinute
                              ? "border-primary bg-primary text-primary-foreground"
                              : "hover:border-primary/50"
                          )}
                        >
                          {slot.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <FieldError control={fm.control} name="startMinute" />
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="pb-reason">Reason for visit (optional)</Label>
                <Textarea id="pb-reason" rows={2} maxLength={300} placeholder="e.g. follow-up on blood test" {...fm.register("reason")} />
                <FieldError control={fm.control} name="reason" />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={close} disabled={isPending}>
                Cancel
              </Button>
              <Button onClick={submit} disabled={isPending}>
                {isPending ? <Loader2 className="animate-spin" /> : <CalendarCheck />} Confirm booking
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function PortalCancelButton({
  appointmentId,
  appointmentNo,
  when,
  allowed,
}: {
  appointmentId: string
  appointmentNo: string
  when: string
  allowed: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [isPending, startTransition] = useTransition()

  if (!allowed) {
    return <span className="text-[11px] text-muted-foreground">Call the front desk to change</span>
  }

  function confirm() {
    startTransition(async () => {
      const result = await cancelPortalAppointment({ appointmentId, reason })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Appointment cancelled")
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 text-xs text-destructive hover:text-destructive"
        onClick={() => setOpen(true)}
        aria-label={`Cancel ${appointmentNo}`}
      >
        <CalendarX className="size-3.5" /> Cancel
      </Button>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Cancel this appointment?</DialogTitle>
          <DialogDescription>
            {appointmentNo} · {when}. The slot is released for someone else.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor={`pc-reason-${appointmentId}`}>Reason (optional)</Label>
          <Input
            id={`pc-reason-${appointmentId}`}
            value={reason}
            maxLength={200}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. feeling better"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
            Keep it
          </Button>
          <Button variant="destructive" onClick={confirm} disabled={isPending}>
            {isPending ? <Loader2 className="animate-spin" /> : null} Cancel appointment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

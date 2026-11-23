"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  CalendarClock,
  CheckCircle2,
  LogIn,
  Loader2,
  PlayCircle,
  UserX,
  XCircle,
} from "lucide-react"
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
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SlotGrid } from "@/components/appointments/slot-grid"
import {
  cancelAppointment,
  checkInAppointment,
  getAvailability,
  markNoShow,
  rescheduleAppointment,
} from "@/lib/actions/appointments"
import { completeConsultation, startConsultation } from "@/lib/actions/opd"
import type { DoctorDayAvailability } from "@/lib/scheduling/availability"
import type { DaySlot } from "@/lib/scheduling/slots"
import { formatDateISO } from "@/lib/time/zone"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { useField, useZodForm } from "@/lib/forms/use-zod-form"
import { cancelAppointmentSchema } from "@/lib/validation/appointment"

export interface AppointmentActionProps {
  id: string
  appointmentNo: string
  status: string
  doctorProfileId: string
  seriesId: string | null
  tokenId: string | null
  dateISO: string
  canUpdate: boolean
  canCancel: boolean
  canConsult: boolean
  locale: string
}

export function AppointmentActions(props: AppointmentActionProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [cancelOpen, setCancelOpen] = useState(false)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const fm = useZodForm(cancelAppointmentSchema, {
    defaultValues: {
      reason: "",
      cancelSeries: false,
    },
  })
  const [reason, setReason] = useField(fm, "reason")
  const [cancelSeries, setCancelSeries] = useField(fm, "cancelSeries")

  const [rescheduleDate, setRescheduleDate] = useState(props.dateISO)
  const [availability, setAvailability] =
    useState<DoctorDayAvailability | null>(null)
  const [loadedKey, setLoadedKey] = useState("")
  const [slot, setSlot] = useState<DaySlot | null>(null)

  const wantedKey = `${props.doctorProfileId}:${rescheduleDate}`

  useEffect(() => {
    if (!rescheduleOpen) return
    let cancelled = false

    startTransition(async () => {
      const result = await getAvailability({
        doctorProfileId: props.doctorProfileId,
        dateISO: rescheduleDate,
      })
      if (cancelled) return
      setAvailability(result.ok ? result.data : null)
      setLoadedKey(wantedKey)
    })

    return () => {
      cancelled = true
    }
  }, [rescheduleOpen, rescheduleDate, props.doctorProfileId, wantedKey])

  const currentAvailability = loadedKey === wantedKey ? availability : null
  const isLoadingSlots = loadedKey !== wantedKey

  function run(
    action: () => Promise<{ ok: boolean; message?: string; error?: string }>
  ) {
    startTransition(async () => {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error ?? "Action failed")
        return
      }
      toast.success(result.message ?? "Done")
      router.refresh()
    })
  }

  const isOpen = ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"].includes(
    props.status
  )

  return (
    <div className="flex flex-wrap items-center gap-2">
      {props.status === "BOOKED" && props.canUpdate ? (
        <Button
          size="sm"
          disabled={isPending}
          onClick={() =>
            run(() =>
              checkInAppointment({ id: props.id }).then((result) =>
                result.ok
                  ? {
                      ok: true,
                      message: `Checked in — OPD token ${result.data.tokenNo}`,
                    }
                  : result
              )
            )
          }
        >
          {isPending ? <Loader2 className="animate-spin" /> : <LogIn />}
          Check in
        </Button>
      ) : null}

      {props.status === "CHECKED_IN" && props.canConsult ? (
        <Button
          size="sm"
          disabled={isPending || !props.tokenId}
          onClick={() =>
            props.tokenId &&
            run(() => startConsultation({ tokenId: props.tokenId! }))
          }
        >
          <PlayCircle /> Start consultation
        </Button>
      ) : null}

      {props.status === "IN_CONSULTATION" && props.canConsult ? (
        <Button
          size="sm"
          disabled={isPending || !props.tokenId}
          onClick={() =>
            props.tokenId &&
            run(() => completeConsultation({ tokenId: props.tokenId! }))
          }
        >
          <CheckCircle2 /> Complete
        </Button>
      ) : null}

      {isOpen && props.canUpdate ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setRescheduleOpen(true)}
          disabled={isPending}
        >
          <CalendarClock /> Reschedule
        </Button>
      ) : null}

      {isOpen && props.canUpdate ? (
        <Button
          size="sm"
          variant="outline"
          disabled={isPending}
          onClick={() => run(() => markNoShow({ id: props.id }))}
        >
          <UserX /> No show
        </Button>
      ) : null}

      {isOpen && props.canCancel ? (
        <Button
          size="sm"
          variant="destructive"
          onClick={() => setCancelOpen(true)}
          disabled={isPending}
        >
          <XCircle /> Cancel
        </Button>
      ) : null}

      {/* ── Cancel dialog ─────────────────────────────────────────────────── */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel {props.appointmentNo}</DialogTitle>
            <DialogDescription>
              Cancellations are audited with the reason you record here.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="cancel-reason">Reason *</Label>
              <Input
                id="cancel-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Patient requested cancellation"
              />
              <FieldError control={fm.control} name="reason" />
            </div>

            {props.seriesId ? (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  checked={cancelSeries}
                  onCheckedChange={(checked) =>
                    setCancelSeries(checked === true)
                  }
                  className="mt-0.5"
                />
                <span>
                  Cancel the entire recurring series
                  <span className="block text-xs text-muted-foreground">
                    Otherwise only this session is cancelled.
                  </span>
                </span>
              </label>
            ) : null}
          </div>

          <FormErrorSummary control={fm.control} names={["cancelSeries"]} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Keep appointment
            </Button>
            <Button
              variant="destructive"
              disabled={isPending}
              onClick={fm.handleSubmit(() =>
                run(async () => {
                  const result = await cancelAppointment({
                    id: props.id,
                    reason,
                    cancelSeries,
                  })
                  if (result.ok) setCancelOpen(false)
                  return result
                }))
              }
            >
              {isPending ? <Loader2 className="animate-spin" /> : <XCircle />}
              Cancel appointment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Reschedule dialog ─────────────────────────────────────────────── */}
      <Dialog open={rescheduleOpen} onOpenChange={setRescheduleOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Reschedule {props.appointmentNo}</DialogTitle>
            <DialogDescription>
              The current appointment is cancelled and a replacement is booked —
              both or neither.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="reschedule-date">New date</Label>
              <Input
                id="reschedule-date"
                type="date"
                value={rescheduleDate}
                onChange={(event) => {
                  setRescheduleDate(event.target.value)
                  setSlot(null)
                }}
              />
              <p className="text-xs text-muted-foreground">
                Moving from {formatDateISO(props.dateISO, props.locale)}
              </p>
            </div>

            <SlotGrid
              slots={currentAvailability?.slots ?? []}
              selected={slot?.startMinute ?? null}
              onSelect={setSlot}
              isLoading={isLoadingSlots}
              closedReason={currentAvailability?.closedReason}
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setRescheduleOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={isPending || !slot}
              onClick={() =>
                run(async () => {
                  if (!slot) return { ok: false as const, error: "Pick a slot" }
                  const result = await rescheduleAppointment({
                    id: props.id,
                    dateISO: rescheduleDate,
                    startMinute: slot.startMinute,
                  })
                  if (result.ok) setRescheduleOpen(false)
                  return result
                })
              }
            >
              {isPending ? (
                <Loader2 className="animate-spin" />
              ) : (
                <CalendarClock />
              )}
              Move appointment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

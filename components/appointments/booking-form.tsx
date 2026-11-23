"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CalendarCheck2, Loader2, Repeat } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import {
  PatientPicker,
  type PickedPatient,
} from "@/components/patients/patient-picker"
import { SlotGrid } from "@/components/appointments/slot-grid"
import { createAppointment, getAvailability } from "@/lib/actions/appointments"
import type { DoctorDayAvailability } from "@/lib/scheduling/availability"
import type { DaySlot } from "@/lib/scheduling/slots"
import { APPOINTMENT_TYPE_LABELS, RECURRENCE_PATTERNS, createAppointmentSchema } from "@/lib/validation/appointment"
import { addDaysISO, formatDateISO, WEEKDAY_LABELS } from "@/lib/time/zone"
import { formatCurrency } from "@/lib/format"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"

export interface BookableDoctor {
  id: string
  name: string
  speciality: string | null
  departmentName: string | null
  consultationFee: string
  isAcceptingAppointments: boolean
  scheduleDays: number[]
}

export function BookingForm({
  doctors,
  todayISO,
  currency,
  locale,
  defaultDoctorId,
}: {
  doctors: BookableDoctor[]
  todayISO: string
  currency: string
  locale: string
  defaultDoctorId?: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [patient, setPatient] = useState<PickedPatient | null>(null)
  const fm = useZodForm(createAppointmentSchema, {
    defaultValues: {
      doctorProfileId: defaultDoctorId ?? "" as string,
      dateISO: todayISO,
      type: "NEW" as "NEW" | "FOLLOW_UP" | "PROCEDURE" | "TELECONSULT",
      source: "WALK_IN" as "WALK_IN" | "PHONE" | "ONLINE" | "PORTAL" | "REFERRAL",
      reason: "",
      notes: "",
    },
  })
  const [doctorId, setDoctorId] = useField(fm, "doctorProfileId")
  const [dateISO, setDateISO] = useField(fm, "dateISO")
  const [availability, setAvailability] =
    useState<DoctorDayAvailability | null>(null)
  const [slot, setSlot] = useState<DaySlot | null>(null)
  const [feeOverride, setFeeOverride] = useState<string | null>(null)

  const [type, setType] = useField(fm, "type")
  const [source, setSource] = useField(fm, "source")
  const [reason, setReason] = useField(fm, "reason")
  const [notes, setNotes] = useField(fm, "notes")

  const [isSeries, setIsSeries] = useState(false)
  const [pattern, setPattern] = useState<
    "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "DAILY"
  >("WEEKLY")
  const [occurrences, setOccurrences] = useState(4)

  const selectedDoctor = doctors.find((doctor) => doctor.id === doctorId)

  // Date strip: today + 13 days, with the doctor's clinic weekdays marked.
  const dateStrip = useMemo(
    () => Array.from({ length: 14 }, (_, index) => addDaysISO(todayISO, index)),
    [todayISO]
  )

  // Availability is fetched whenever the doctor/date pair changes. Nothing is
  // cleared eagerly: a stale result is simply not displayed, which keeps the
  // effect free of synchronous setState (React Compiler requirement).
  useEffect(() => {
    if (!doctorId) return
    let cancelled = false

    startTransition(async () => {
      const result = await getAvailability({
        doctorProfileId: doctorId,
        dateISO,
      })
      if (cancelled) return
      setAvailability(result.ok ? result.data : null)
      if (!result.ok) toast.error(result.error)
    })

    return () => {
      cancelled = true
    }
  }, [doctorId, dateISO])

  const currentAvailability =
    availability &&
    availability.doctor.id === doctorId &&
    availability.dateISO === dateISO
      ? availability
      : null
  const isLoadingSlots = Boolean(doctorId) && currentAvailability === null

  // The fee follows the doctor's tariff unless the clerk types an override.
  const suggestedFee = currentAvailability
    ? String(
        Number(
          type === "FOLLOW_UP"
            ? currentAvailability.doctor.followUpFee
            : currentAvailability.doctor.consultationFee
        )
      )
    : "0"
  const fee = feeOverride ?? suggestedFee

  const submit = fm.handleSubmit(() => {
    if (!patient) {
      toast.error("Choose a patient first.")
      return
    }
    if (!doctorId || !slot) {
      toast.error("Choose a doctor and a time slot.")
      return
    }

    startTransition(async () => {
      const result = await createAppointment({
        patientId: patient.id,
        doctorProfileId: doctorId,
        dateISO,
        startMinute: slot.startMinute,
        type,
        source,
        reason,
        notes,
        fee: Number(fee) || 0,
        recurrence: isSeries
          ? { pattern, interval: 1, occurrences }
          : { pattern: "NONE", interval: 1, occurrences: 1 },
      })

      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        router.refresh()
        return
      }

      toast.success(result.message ?? "Appointment booked")
      router.push(`/appointments/${result.data.appointments[0]?.id ?? ""}`)
      router.refresh()
    })
  })

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="space-y-4 lg:col-span-3">
        {/* Patient */}
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-medium">Patient</h2>
          <PatientPicker value={patient} onChange={setPatient} autoFocus />
        </section>

        {/* Doctor + date */}
        <section className="space-y-4 rounded-lg border bg-card p-4">
          <div className="space-y-2">
            <Label htmlFor="doctor">Doctor</Label>
            <Select
              value={doctorId}
              onValueChange={(value) => {
                setDoctorId(value)
                setSlot(null)
                setFeeOverride(null)
              }}
            >
              <SelectTrigger id="doctor" className="w-full">
                <SelectValue placeholder="Choose a doctor" />
              </SelectTrigger>
              <SelectContent>
                {doctors.map((doctor) => (
                  <SelectItem
                    key={doctor.id}
                    value={doctor.id}
                    disabled={!doctor.isAcceptingAppointments}
                  >
                    {doctor.name}
                    {doctor.speciality ? ` — ${doctor.speciality}` : ""}
                    {doctor.departmentName ? ` (${doctor.departmentName})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="doctorProfileId" />
            {selectedDoctor && !selectedDoctor.isAcceptingAppointments ? (
              <p className="text-xs text-destructive">
                This doctor is not accepting new appointments.
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label>Date</Label>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {dateStrip.map((date) => {
                const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
                const hasClinic = selectedDoctor?.scheduleDays.includes(weekday)
                const isSelected = date === dateISO

                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => {
                      setDateISO(date)
                      setSlot(null)
                    }}
                    className={`flex min-w-14 flex-col items-center rounded-md border px-2 py-1.5 text-xs transition-colors ${
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : hasClinic
                          ? "hover:border-foreground/30 hover:bg-muted/60"
                          : "text-muted-foreground/70"
                    }`}
                  >
                    <span className="uppercase">
                      {formatDateISO(date, locale).split(",")[0]}
                    </span>
                    <span className="text-sm font-medium tabular-nums">
                      {date.slice(8)}
                    </span>
                    <span
                      className={`mt-0.5 size-1 rounded-full ${
                        hasClinic ? "bg-current opacity-70" : "opacity-0"
                      }`}
                    />
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <Label>Available slots</Label>
              {currentAvailability ? (
                <span className="text-xs text-muted-foreground">
                  {currentAvailability.summary.available} open ·{" "}
                  {WEEKDAY_LABELS[currentAvailability.weekday]}
                </span>
              ) : null}
            </div>
            <SlotGrid
              slots={currentAvailability?.slots ?? []}
              selected={slot?.startMinute ?? null}
              onSelect={setSlot}
              isLoading={isLoadingSlots}
              closedReason={currentAvailability?.closedReason}
            />
          </div>
        </section>

        {/* Visit details */}
        <section className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="type">Visit type</Label>
            <Select
              value={type}
              onValueChange={(value) => setType(value as typeof type)}
            >
              <SelectTrigger id="type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(APPOINTMENT_TYPE_LABELS).map(
                  ([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  )
                )}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="type" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="source">Booking source</Label>
            <Select
              value={source}
              onValueChange={(value) => setSource(value as typeof source)}
            >
              <SelectTrigger id="source" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="WALK_IN">Walk-in / front desk</SelectItem>
                <SelectItem value="PHONE">Phone</SelectItem>
                <SelectItem value="ONLINE">Online</SelectItem>
                <SelectItem value="PORTAL">Patient portal</SelectItem>
                <SelectItem value="REFERRAL">Referral</SelectItem>
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="source" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="fee">Consultation fee</Label>
            <Input
              id="fee"
              type="number"
              min={0}
              step="1"
              value={fee}
              onChange={(event) => setFeeOverride(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {formatCurrency(fee, { currency, locale })}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="reason">Reason for visit</Label>
            <Input
              id="reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Chest pain review"
            />
            <FieldError control={fm.control} name="reason" />
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="notes">Notes for the doctor</Label>
            <Textarea
              id="notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Optional — visible on the appointment sheet"
            />
            <FieldError control={fm.control} name="notes" />
          </div>
        </section>

        {/* Series */}
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <Label htmlFor="series" className="flex items-center gap-1.5">
                <Repeat className="size-3.5" /> Repeat this appointment
              </Label>
              <p className="text-xs text-muted-foreground">
                Book a recurring series for follow-ups and physiotherapy-style
                visits.
              </p>
            </div>
            <Switch
              id="series"
              checked={isSeries}
              onCheckedChange={setIsSeries}
            />
          </div>

          {isSeries ? (
            <>
              <Separator />
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="pattern">Repeat</Label>
                  <Select
                    value={pattern}
                    onValueChange={(value) =>
                      setPattern(value as typeof pattern)
                    }
                  >
                    <SelectTrigger id="pattern" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RECURRENCE_PATTERNS.filter(
                        (option) => option !== "NONE"
                      ).map((option) => (
                        <SelectItem key={option} value={option}>
                          {option.charAt(0) + option.slice(1).toLowerCase()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="occurrences">Number of sessions</Label>
                  <Input
                    id="occurrences"
                    type="number"
                    min={2}
                    max={52}
                    value={occurrences}
                    onChange={(event) =>
                      setOccurrences(Number(event.target.value))
                    }
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Each session is booked at the same time and must be free. If any
                date is unavailable the whole series is rejected — nothing is
                half-booked.
              </p>
            </>
          ) : null}
        </section>
      </div>

      {/* Summary rail */}
      <aside className="lg:col-span-2">
        <FormErrorSummary control={fm.control} names={["dateISO"]} />
        <div className="sticky top-20 space-y-3 rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium">Booking summary</h2>

          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Patient</dt>
              <dd className="truncate text-right">{patient?.name ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Doctor</dt>
              <dd className="truncate text-right">
                {selectedDoctor?.name ?? "—"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Date</dt>
              <dd className="text-right">{formatDateISO(dateISO, locale)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Time</dt>
              <dd className="text-right tabular-nums">{slot?.time ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Fee</dt>
              <dd className="text-right">
                {formatCurrency(fee, { currency, locale })}
              </dd>
            </div>
            {isSeries ? (
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Series</dt>
                <dd className="text-right">
                  {occurrences}× {pattern.toLowerCase()}
                </dd>
              </div>
            ) : null}
          </dl>

          <Separator />

          {currentAvailability &&
          !currentAvailability.slots.some(
            (candidate) => candidate.state === "available"
          ) ? (
            <Alert>
              <AlertDescription className="text-xs">
                No bookable slots on this date. Try another day or check the
                doctor&apos;s schedule.
              </AlertDescription>
            </Alert>
          ) : null}

          <Button
            className="w-full"
            disabled={isPending || !patient || !slot}
            onClick={submit}
          >
            {isPending ? (
              <Loader2 className="animate-spin" />
            ) : (
              <CalendarCheck2 />
            )}
            {isSeries ? `Book ${occurrences} appointments` : "Book appointment"}
          </Button>

          <p className="text-[11px] text-muted-foreground">
            Slots are reserved under a serializable transaction — two clerks
            cannot claim the same slot.
          </p>
        </div>
      </aside>
    </div>
  )
}

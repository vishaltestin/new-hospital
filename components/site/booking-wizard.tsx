"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useState, useTransition } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  AlertCircle,
  CalendarDays,
  Check,
  CircleCheck,
  Clock,
  Loader2,
  Moon,
  Printer,
  Search,
  Sun,
  Sunset,
} from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { DoctorAvatar, formatRupees } from "@/components/site/site-bits"
import {
  bookPublicAppointment,
  getPublicSlots,
  type PublicBookingConfirmation,
  type PublicSlot,
} from "@/lib/actions/public-booking"
import type { PublicDoctor } from "@/lib/public/site"
import { cn } from "@/lib/utils"
import {
  publicBookingSchema,
  type PublicBookingInput,
  type PublicBookingValues,
} from "@/lib/validation/public-booking"

type Step = 1 | 2 | 3 | 4

const STEPS = [
  { id: 1, label: "Doctor" },
  { id: 2, label: "Date & time" },
  { id: 3, label: "Patient details" },
] as const

const dayFormat = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" })
const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", timeZone: "UTC" })
const monthFormat = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" })
const longFormat = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`)

export function BookingWizard({
  doctors,
  departments,
  days,
  initialDoctorId,
  initialSpeciality,
  initialDate,
  phone,
  patientIdLabel,
}: {
  doctors: PublicDoctor[]
  departments: { id: string; name: string; code: string }[]
  days: { dateISO: string; weekday: number }[]
  initialDoctorId: string | null
  initialSpeciality: string | null
  initialDate: string | null
  phone: string | null
  patientIdLabel: string
}) {
  const [step, setStep] = useState<Step>(initialDoctorId ? 2 : 1)
  const [speciality, setSpeciality] = useState<string>(
    initialSpeciality && departments.some((d) => d.id === initialSpeciality) ? initialSpeciality : "all"
  )
  const [query, setQuery] = useState("")
  const [doctorId, setDoctorId] = useState<string | null>(initialDoctorId)
  const doctor = doctors.find((d) => d.id === doctorId) ?? null

  const firstOpenDay = useCallback(
    (d: PublicDoctor | null) => days.find((day) => d?.weekdays.includes(day.weekday))?.dateISO ?? null,
    [days]
  )
  const [dateISO, setDateISO] = useState<string | null>(
    initialDate ?? firstOpenDay(doctors.find((d) => d.id === initialDoctorId) ?? null)
  )
  // Until the visitor picks a date themselves, skip days with nothing left.
  const [autoAdvance, setAutoAdvance] = useState(!initialDate)
  const [slot, setSlot] = useState<PublicSlot | null>(null)
  const [slots, setSlots] = useState<PublicSlot[] | null>(null)
  const [closedReason, setClosedReason] = useState<string | null>(null)
  const [slotError, setSlotError] = useState<string | null>(null)
  const [loadingSlots, startSlots] = useTransition()
  const [submitting, startSubmit] = useTransition()
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<PublicBookingConfirmation | null>(null)

  const visibleDoctors = useMemo(() => {
    const q = query.trim().toLowerCase()
    return doctors.filter(
      (d) =>
        (speciality === "all" || d.departmentId === speciality) &&
        (!q || `${d.name} ${d.speciality ?? ""} ${d.departmentName ?? ""}`.toLowerCase().includes(q))
    )
  }, [doctors, speciality, query])

  const loadSlots = useCallback(
    (forDoctor: string, forDate: string) => {
      startSlots(async () => {
        setSlotError(null)
        const result = await getPublicSlots({ doctorProfileId: forDoctor, dateISO: forDate })
        if (result.ok) {
          setSlots(result.data.slots)
          setClosedReason(result.data.closedReason)
          if (autoAdvance && !result.data.slots.some((s) => s.available)) {
            const current = doctors.find((d) => d.id === forDoctor)
            const next = days.find((day) => day.dateISO > forDate && current?.weekdays.includes(day.weekday))
            if (next) {
              setSlots(null)
              setDateISO(next.dateISO)
              return
            }
          }
        } else {
          setSlots([])
          setClosedReason(null)
          setSlotError(result.error)
        }
      })
    },
    [autoAdvance, doctors, days]
  )

  // Fetch slots whenever the doctor/date pair on step 2 changes.
  useEffect(() => {
    if (step === 2 && doctorId && dateISO) loadSlots(doctorId, dateISO)
  }, [step, doctorId, dateISO, loadSlots])

  const scrollTop = () =>
    document.getElementById("booking-top")?.scrollIntoView({ behavior: "smooth", block: "start" })

  const form = useForm<PublicBookingInput, unknown, PublicBookingValues>({
    resolver: zodResolver(publicBookingSchema),
    defaultValues: {
      doctorProfileId: "",
      dateISO: "",
      startMinute: 0,
      firstName: "",
      lastName: "",
      phone: "",
      email: "",
      gender: undefined,
      dateOfBirth: "",
      reason: "",
      consent: false,
      website: "",
    },
    mode: "onTouched",
  })

  function chooseDoctor(next: PublicDoctor) {
    setDoctorId(next.id)
    setAutoAdvance(true)
    setSlot(null)
    setSlots(null)
    setDateISO(firstOpenDay(next))
    setStep(2)
    scrollTop()
  }

  function continueToDetails() {
    if (!doctor || !dateISO || !slot) return
    form.setValue("doctorProfileId", doctor.id)
    form.setValue("dateISO", dateISO)
    form.setValue("startMinute", slot.startMinute)
    setFormError(null)
    setStep(3)
    scrollTop()
  }

  function onSubmit(values: PublicBookingValues) {
    setFormError(null)
    startSubmit(async () => {
      const result = await bookPublicAppointment(values)
      if (result.ok) {
        setConfirmation(result.data)
        setStep(4)
        scrollTop()
        return
      }
      if (result.fieldErrors) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          if (messages[0]) form.setError(field as keyof PublicBookingInput, { message: messages[0] })
        }
      }
      // Someone else took the slot between viewing and confirming.
      if (result.code === "CONFLICT" && /slot|full|booked|available/i.test(result.error)) {
        setSlot(null)
        setStep(2)
        setSlotError(`${result.error} Please pick another time.`)
        if (doctorId && dateISO) loadSlots(doctorId, dateISO)
        scrollTop()
        return
      }
      setFormError(result.error)
    })
  }

  function startOver() {
    form.reset()
    setConfirmation(null)
    setSlot(null)
    setSlots(null)
    setDoctorId(null)
    setStep(1)
    scrollTop()
  }

  const grouped = useMemo(() => {
    const groups = [
      { key: "morning", label: "Morning", icon: Sun, items: [] as PublicSlot[] },
      { key: "afternoon", label: "Afternoon", icon: Sunset, items: [] as PublicSlot[] },
      { key: "evening", label: "Evening", icon: Moon, items: [] as PublicSlot[] },
    ]
    for (const s of slots ?? []) {
      groups[s.startMinute < 12 * 60 ? 0 : s.startMinute < 16 * 60 ? 1 : 2].items.push(s)
    }
    return groups.filter((g) => g.items.length)
  }, [slots])

  const openCount = (slots ?? []).filter((s) => s.available).length

  return (
    <div id="booking-top" className="mt-8 scroll-mt-28">
      {step < 4 ? (
        <ol className="mb-6 flex items-center gap-2 text-sm" aria-label="Booking progress">
          {STEPS.map((s, index) => {
            const done = step > s.id
            const current = step === s.id
            return (
              <li key={s.id} className="flex flex-1 items-center gap-2">
                <button
                  type="button"
                  disabled={!done}
                  onClick={() => done && setStep(s.id as Step)}
                  aria-current={current ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-2 whitespace-nowrap font-medium",
                    current ? "text-primary" : done ? "text-slate-900 hover:text-primary" : "text-slate-400"
                  )}
                >
                  <span
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full border text-xs",
                      current && "border-primary bg-primary text-white",
                      done && "border-emerald-600 bg-emerald-600 text-white",
                      !current && !done && "bg-white"
                    )}
                  >
                    {done ? <Check className="size-4" aria-hidden /> : s.id}
                  </span>
                  <span className={cn(!current && "hidden sm:inline")}>{s.label}</span>
                </button>
                {index < STEPS.length - 1 ? <span className="h-px flex-1 bg-slate-200" aria-hidden /> : null}
              </li>
            )
          })}
        </ol>
      ) : null}

      <div className={cn("grid grid-cols-1 gap-6", step < 4 && "lg:grid-cols-[1fr_320px]")}>
        <div className="min-w-0 rounded-xl border bg-white p-5 sm:p-6">
          {/* Step 1 — doctor */}
          {step === 1 ? (
            <section aria-labelledby="step-doctor">
              <h2 id="step-doctor" className="text-lg font-semibold text-slate-900">Choose a doctor</h2>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search by name or speciality"
                    className="h-11 pl-9"
                    aria-label="Search doctors"
                  />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Speciality">
                {[{ id: "all", name: "All" }, ...departments].map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSpeciality(d.id)}
                    aria-pressed={speciality === d.id}
                    className={cn(
                      "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                      speciality === d.id ? "border-primary bg-primary text-white" : "bg-white text-slate-700 hover:border-primary/50"
                    )}
                  >
                    {d.name}
                  </button>
                ))}
              </div>
              <ul className="mt-5 grid gap-3 md:grid-cols-2">
                {visibleDoctors.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => chooseDoctor(d)}
                      className={cn(
                        "flex h-full w-full items-start gap-3 rounded-lg border p-4 text-left transition hover:border-primary hover:shadow-sm",
                        d.id === doctorId && "border-primary ring-2 ring-primary/15"
                      )}
                    >
                      <DoctorAvatar name={d.name} initials={d.initials} className="size-11 text-sm ring-2" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-slate-900">{d.name}</span>
                        <span className="block text-sm text-primary">{d.speciality ?? d.departmentName}</span>
                        <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-slate-500">
                          <span>{d.clinicDays}</span>
                          <span className="font-medium text-slate-700">{formatRupees(d.consultationFee)}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {visibleDoctors.length === 0 ? (
                <p className="mt-5 rounded-lg border border-dashed p-8 text-center text-sm text-slate-600">
                  No doctors match that search.
                </p>
              ) : null}
            </section>
          ) : null}

          {/* Step 2 — date & slot */}
          {step === 2 && doctor ? (
            <section aria-labelledby="step-slot">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="step-slot" className="text-lg font-semibold text-slate-900">Pick a date and time</h2>
                <Button variant="link" className="h-auto p-0" onClick={() => setStep(1)}>Change doctor</Button>
              </div>
              <div className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-2" role="listbox" aria-label="Date">
                {days.map((day) => {
                  const sits = doctor.weekdays.includes(day.weekday)
                  const selected = day.dateISO === dateISO
                  return (
                    <button
                      key={day.dateISO}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      disabled={!sits}
                      onClick={() => {
                        setAutoAdvance(false)
                        setDateISO(day.dateISO)
                        setSlot(null)
                      }}
                      className={cn(
                        "flex w-16 shrink-0 flex-col items-center rounded-lg border px-2 py-2.5 text-center transition",
                        selected
                          ? "border-primary bg-primary text-white"
                          : sits
                            ? "bg-white hover:border-primary/60"
                            : "cursor-not-allowed bg-slate-50 text-slate-300"
                      )}
                    >
                      <span className={cn("text-xs", selected ? "text-blue-100" : "text-slate-500", !sits && "text-slate-300")}>
                        {dayFormat.format(asDate(day.dateISO))}
                      </span>
                      <span className="text-lg font-semibold leading-tight">{dateFormat.format(asDate(day.dateISO))}</span>
                      <span className={cn("text-[11px]", selected ? "text-blue-100" : "text-slate-500", !sits && "text-slate-300")}>
                        {monthFormat.format(asDate(day.dateISO))}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="mt-5" aria-live="polite">
                {slotError ? (
                  <Alert variant="destructive" className="mb-4">
                    <AlertCircle className="size-4" />
                    <AlertDescription>{slotError}</AlertDescription>
                  </Alert>
                ) : null}
                {!dateISO ? (
                  <p className="text-sm text-slate-600">This doctor has no clinic in the next two weeks. Please call the front desk.</p>
                ) : loadingSlots || slots === null ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {Array.from({ length: 10 }, (_, i) => (
                      <Skeleton key={i} className="h-10 rounded-md" />
                    ))}
                  </div>
                ) : closedReason ? (
                  <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">{closedReason} Try another date.</p>
                ) : openCount === 0 ? (
                  <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
                    No open slots left on {longFormat.format(asDate(dateISO))}. Try another date.
                  </p>
                ) : (
                  <div className="space-y-5">
                    <p className="text-sm text-slate-600">
                      <span className="font-medium text-slate-900">{openCount} open slot{openCount > 1 ? "s" : ""}</span> on{" "}
                      {longFormat.format(asDate(dateISO))}
                    </p>
                    {grouped.map((group) => (
                      <div key={group.key}>
                        <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-slate-700">
                          <group.icon className="size-4 text-slate-400" aria-hidden /> {group.label}
                        </p>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                          {group.items.map((s) => (
                            <button
                              key={s.startMinute}
                              type="button"
                              disabled={!s.available}
                              onClick={() => setSlot(s)}
                              aria-pressed={slot?.startMinute === s.startMinute}
                              className={cn(
                                "h-10 rounded-md border text-sm font-medium tabular-nums transition",
                                slot?.startMinute === s.startMinute
                                  ? "border-primary bg-primary text-white"
                                  : s.available
                                    ? "bg-white text-slate-800 hover:border-primary hover:text-primary"
                                    : "cursor-not-allowed bg-slate-50 text-slate-300 line-through"
                              )}
                            >
                              {s.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="mt-6 flex justify-end border-t pt-5">
                <Button size="lg" disabled={!slot} onClick={continueToDetails}>
                  Continue
                </Button>
              </div>
            </section>
          ) : null}

          {/* Step 3 — patient details */}
          {step === 3 && doctor && slot && dateISO ? (
            <section aria-labelledby="step-details">
              <h2 id="step-details" className="text-lg font-semibold text-slate-900">Patient details</h2>
              <p className="mt-1 text-sm text-slate-600">
                Booking for someone else? Enter their details — the mobile number can be yours.
              </p>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="mt-5 grid gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="firstName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>First name</FormLabel>
                        <FormControl><Input autoComplete="given-name" className="h-11" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="lastName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Last name</FormLabel>
                        <FormControl><Input autoComplete="family-name" className="h-11" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Mobile number</FormLabel>
                        <div className="flex">
                          <span className="flex h-11 items-center rounded-l-md border border-r-0 bg-slate-50 px-3 text-sm text-slate-600">+91</span>
                          <FormControl>
                            <Input type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="98XXXXXXXX" className="h-11 rounded-l-none" {...field} />
                          </FormControl>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email <span className="font-normal text-slate-400">(optional)</span></FormLabel>
                        <FormControl><Input type="email" autoComplete="email" className="h-11" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="gender"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Gender</FormLabel>
                        <div role="radiogroup" aria-label="Gender" className="grid grid-cols-3 gap-2">
                          {(["FEMALE", "MALE", "OTHER"] as const).map((value) => (
                            <button
                              key={value}
                              type="button"
                              role="radio"
                              aria-checked={field.value === value}
                              onClick={() => field.onChange(value)}
                              onBlur={field.onBlur}
                              className={cn(
                                "h-11 rounded-md border text-sm font-medium capitalize transition",
                                field.value === value ? "border-primary bg-primary/5 text-primary ring-1 ring-primary" : "bg-white hover:border-primary/50"
                              )}
                            >
                              {value.toLowerCase()}
                            </button>
                          ))}
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="dateOfBirth"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Date of birth <span className="font-normal text-slate-400">(optional)</span></FormLabel>
                        <FormControl><Input type="date" max={days[0]?.dateISO} className="h-11" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="reason"
                    render={({ field }) => (
                      <FormItem className="sm:col-span-2">
                        <FormLabel>Reason for visit <span className="font-normal text-slate-400">(optional)</span></FormLabel>
                        <FormControl>
                          <Textarea rows={3} placeholder="e.g. knee pain for two weeks, follow-up of blood reports" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {/* Honeypot: hidden from people, irresistible to bots. */}
                  <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                    <label>
                      Website
                      <input tabIndex={-1} autoComplete="off" {...form.register("website")} />
                    </label>
                  </div>
                  <FormField
                    control={form.control}
                    name="consent"
                    render={({ field }) => (
                      <FormItem className="sm:col-span-2">
                        <div className="flex items-start gap-3 rounded-lg bg-slate-50 p-3">
                          <FormControl>
                            <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} className="mt-0.5" />
                          </FormControl>
                          <FormLabel className="text-sm font-normal leading-relaxed text-slate-700">
                            I confirm these details are correct and agree to be contacted about this appointment. In an emergency I will
                            call {phone ?? "the hospital"} or 112 instead of booking online.
                          </FormLabel>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {formError ? (
                    <Alert variant="destructive" className="sm:col-span-2">
                      <AlertCircle className="size-4" />
                      <AlertDescription>{formError}</AlertDescription>
                    </Alert>
                  ) : null}
                  <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:col-span-2 sm:flex-row sm:justify-between">
                    <Button type="button" variant="outline" onClick={() => setStep(2)} disabled={submitting}>
                      Back
                    </Button>
                    <Button type="submit" size="lg" disabled={submitting}>
                      {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                      {submitting ? "Confirming…" : "Confirm appointment"}
                    </Button>
                  </div>
                </form>
              </Form>
            </section>
          ) : null}

          {/* Step 4 — confirmation */}
          {step === 4 && confirmation ? (
            <section aria-labelledby="step-done" className="mx-auto max-w-2xl py-4 text-center">
              <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <CircleCheck className="size-8" aria-hidden />
              </span>
              <h2 id="step-done" className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Your appointment is booked</h2>
              <p className="mt-1.5 text-slate-600">
                Please arrive 15 minutes early with a photo ID. Show this number at reception.
              </p>
              <dl className="mt-6 grid gap-px overflow-hidden rounded-xl border bg-slate-200 text-left sm:grid-cols-2">
                {[
                  ["Appointment no.", confirmation.appointmentNo],
                  [patientIdLabel, confirmation.patientMrn],
                  ["Patient", confirmation.patientName],
                  ["Doctor", `${confirmation.doctorName}${confirmation.speciality ? ` · ${confirmation.speciality}` : ""}`],
                  ["Date", confirmation.dateLabel],
                  ["Time", `${confirmation.timeLabel}${confirmation.room ? ` · Room ${confirmation.room}` : ""}`],
                  ["Consultation fee", `₹${confirmation.fee} — pay at reception`],
                  ["Status", "Booked"],
                ].map(([label, value]) => (
                  <div key={label} className="bg-white p-4">
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">{value}</dd>
                  </div>
                ))}
              </dl>
              {confirmation.isNewPatient ? (
                <p className="mt-4 text-sm text-slate-600">
                  We have created your hospital record. Keep your {patientIdLabel} — it links every visit, report and bill.
                </p>
              ) : null}
              <div className="mt-6 flex flex-wrap justify-center gap-3 print:hidden">
                <Button variant="outline" onClick={() => window.print()}>
                  <Printer className="size-4" aria-hidden /> Print
                </Button>
                <Button variant="outline" onClick={startOver}>Book another</Button>
                <Button asChild><Link href="/">Back to home</Link></Button>
              </div>
              {phone ? (
                <p className="mt-6 text-sm text-slate-500">
                  Need to change or cancel? Call <a className="font-medium text-primary" href={`tel:${phone.replace(/\s/g, "")}`}>{phone}</a>.
                </p>
              ) : null}
            </section>
          ) : null}
        </div>

        {/* Summary */}
        {step < 4 ? (
          <aside className="h-fit rounded-xl border bg-white p-5 lg:sticky lg:top-28">
            <h2 className="text-sm font-semibold text-slate-900">Your booking</h2>
            {doctor ? (
              <div className="mt-4 flex items-center gap-3">
                <DoctorAvatar name={doctor.name} initials={doctor.initials} className="size-11 text-sm ring-2" />
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">{doctor.name}</p>
                  <p className="truncate text-sm text-slate-500">{doctor.speciality ?? doctor.departmentName}</p>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500">Choose a doctor to begin.</p>
            )}
            <dl className="mt-4 space-y-3 border-t pt-4 text-sm">
              <div className="flex items-center gap-2.5">
                <CalendarDays className="size-4 text-slate-400" aria-hidden />
                <dt className="sr-only">Date</dt>
                <dd className={cn(dateISO && doctor ? "text-slate-800" : "text-slate-400")}>
                  {dateISO && doctor ? longFormat.format(asDate(dateISO)) : "Date not chosen"}
                </dd>
              </div>
              <div className="flex items-center gap-2.5">
                <Clock className="size-4 text-slate-400" aria-hidden />
                <dt className="sr-only">Time</dt>
                <dd className={cn(slot ? "text-slate-800" : "text-slate-400")}>{slot ? slot.label : "Time not chosen"}</dd>
              </div>
            </dl>
            {doctor ? (
              <div className="mt-4 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                <span className="text-slate-600">Consultation fee</span>
                <span className="font-semibold text-slate-900">{formatRupees(doctor.consultationFee)}</span>
              </div>
            ) : null}
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              No payment now — pay at reception on arrival. Free cancellation by phone.
            </p>
          </aside>
        ) : null}
      </div>
    </div>
  )
}

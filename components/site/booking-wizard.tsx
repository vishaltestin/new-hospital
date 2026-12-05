"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useState, useTransition } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertCircle, ArrowLeft, ArrowRight, Check, Loader2, Printer, Search } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Checkbox } from "@/components/ui/checkbox"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { DoctorThumb, formatRupees } from "@/components/site/site-bits"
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
      { key: "morning", label: "Morning", items: [] as PublicSlot[] },
      { key: "afternoon", label: "Afternoon", items: [] as PublicSlot[] },
      { key: "evening", label: "Evening", items: [] as PublicSlot[] },
    ]
    for (const s of slots ?? []) {
      groups[s.startMinute < 12 * 60 ? 0 : s.startMinute < 16 * 60 ? 1 : 2].items.push(s)
    }
    return groups.filter((g) => g.items.length)
  }, [slots])

  const openCount = (slots ?? []).filter((s) => s.available).length

  const fieldClass =
    "h-12 rounded-none border-0 border-b border-[#0B1F3A]/25 bg-transparent px-0 text-[16px] shadow-none focus-visible:border-primary focus-visible:ring-0 aria-invalid:border-red-600 aria-invalid:ring-0"
  const labelClass = "text-[13px] font-medium text-slate-600"

  return (
    <div id="booking-top" className="scroll-mt-32">
      {step < 4 ? (
        <ol className="grid grid-cols-3 border-t-2 border-[#0B1F3A]" aria-label="Booking progress">
          {STEPS.map((s) => {
            const done = step > s.id
            const current = step === s.id
            return (
              <li key={s.id} className={cn("-mt-0.5 border-t-2", current || done ? "border-primary" : "border-transparent")}>
                <button
                  type="button"
                  disabled={!done}
                  onClick={() => done && setStep(s.id as Step)}
                  aria-current={current ? "step" : undefined}
                  className={cn(
                    "flex w-full items-baseline gap-2 py-4 text-left text-[14px] font-semibold sm:gap-3 sm:text-[15px]",
                    current ? "text-[#0B1F3A]" : done ? "text-slate-600 hover:text-primary" : "text-slate-400"
                  )}
                >
                  <span className={cn("tabular-nums text-[13px]", current || done ? "text-primary" : "text-slate-400")}>
                    {done ? <Check className="inline size-3.5" aria-hidden /> : `0${s.id}`}
                  </span>
                  <span className={cn(!current && "hidden sm:inline")}>{s.label}</span>
                </button>
              </li>
            )
          })}
        </ol>
      ) : null}

      <div className={cn("grid grid-cols-1 gap-12", step < 4 && "lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-16")}>
        <div className="min-w-0 pt-8">
          {/* Step 1 — doctor */}
          {step === 1 ? (
            <section aria-labelledby="step-doctor">
              <h2 id="step-doctor" className="text-[30px] font-editorial font-normal tracking-[-0.015em] text-[#0B1F3A]">Choose a consultant</h2>
              <div className="relative mt-6">
                <Search className="pointer-events-none absolute left-0 top-1/2 size-5 -translate-y-1/2 text-slate-400" aria-hidden />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search by name or speciality"
                  className={cn(fieldClass, "pl-8 text-[18px]")}
                  aria-label="Search doctors"
                />
              </div>
              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2" role="group" aria-label="Speciality">
                {[{ id: "all", name: "All specialities" }, ...departments].map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSpeciality(d.id)}
                    aria-pressed={speciality === d.id}
                    className={cn(
                      "border-b-2 pb-1 text-[14px] font-medium transition-colors",
                      speciality === d.id ? "border-primary text-[#0B1F3A]" : "border-transparent text-slate-500 hover:text-[#0B1F3A]"
                    )}
                  >
                    {d.name}
                  </button>
                ))}
              </div>
              <ul className="mt-8 divide-y divide-slate-200 border-y border-slate-200">
                {visibleDoctors.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => chooseDoctor(d)}
                      className={cn(
                        "group grid w-full grid-cols-[3.5rem_1fr_auto] items-center gap-x-5 py-4 text-left transition-colors hover:bg-[#F5F4EF] sm:grid-cols-[4rem_1fr_9rem_auto] sm:px-3",
                        d.id === doctorId && "bg-[#F5F4EF]"
                      )}
                    >
                      <DoctorThumb doctor={d} className="w-14 sm:w-16" />
                      <span className="min-w-0">
                        <span className="block text-[18px] font-semibold tracking-[-0.01em] text-[#0B1F3A] group-hover:text-primary">{d.name}</span>
                        <span className="block text-[14px] text-slate-600">{d.speciality ?? d.departmentName}</span>
                        <span className="mt-1 block text-[13px] text-slate-500 sm:hidden">
                          {d.clinicDays} · {formatRupees(d.consultationFee)}
                        </span>
                      </span>
                      <span className="hidden text-[13px] text-slate-500 sm:block">
                        {d.clinicDays}
                        <span className="block font-semibold tabular-nums text-[#0B1F3A]">{formatRupees(d.consultationFee)}</span>
                      </span>
                      <ArrowRight className="size-5 text-slate-300 transition-colors group-hover:text-primary" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              {visibleDoctors.length === 0 ? (
                <p className="border-b border-slate-200 py-10 text-center text-[15px] text-slate-600">No consultants match that search.</p>
              ) : null}
            </section>
          ) : null}

          {/* Step 2 — date & slot */}
          {step === 2 && doctor ? (
            <section aria-labelledby="step-slot">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 id="step-slot" className="text-[30px] font-editorial font-normal tracking-[-0.015em] text-[#0B1F3A]">Pick a date and time</h2>
                <button type="button" onClick={() => setStep(1)} className="text-[14px] font-semibold text-primary hover:underline">
                  Change doctor
                </button>
              </div>
              <p className="mt-2 text-[15px] text-slate-600">
                {doctor.name} sees patients on {doctor.clinicDays}. Greyed-out dates have no clinic.
              </p>
              <div className="mt-6 flex overflow-x-auto border-y border-slate-200" role="listbox" aria-label="Date">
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
                        "flex w-[4.25rem] shrink-0 flex-col items-center border-r border-slate-200 py-3 text-center transition-colors last:border-r-0",
                        selected
                          ? "bg-[#0B1F3A] text-white"
                          : sits
                            ? "text-[#0B1F3A] hover:bg-[#F5F4EF]"
                            : "cursor-not-allowed text-slate-300"
                      )}
                    >
                      <span className={cn("text-[11px] font-semibold uppercase tracking-[0.12em]", selected ? "text-white/70" : sits ? "text-slate-500" : "")}>
                        {dayFormat.format(asDate(day.dateISO))}
                      </span>
                      <span className="mt-1 text-[22px] font-semibold leading-none tabular-nums">{dateFormat.format(asDate(day.dateISO))}</span>
                      <span className={cn("mt-1 text-[11px]", selected ? "text-white/70" : sits ? "text-slate-500" : "")}>
                        {monthFormat.format(asDate(day.dateISO))}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="mt-8" aria-live="polite">
                {slotError ? (
                  <Alert variant="destructive" className="mb-6 rounded-none border-0 border-l-2 border-red-600 bg-red-50">
                    <AlertCircle className="size-4" />
                    <AlertDescription>{slotError}</AlertDescription>
                  </Alert>
                ) : null}
                {!dateISO ? (
                  <p className="border-l-2 border-amber-500 pl-4 text-[15px] text-slate-700">
                    This doctor has no clinic in the next two weeks. Please call the front desk.
                  </p>
                ) : loadingSlots || slots === null ? (
                  <div className="grid grid-cols-3 gap-px sm:grid-cols-5">
                    {Array.from({ length: 10 }, (_, i) => (
                      <Skeleton key={i} className="h-11 rounded-none" />
                    ))}
                  </div>
                ) : closedReason ? (
                  <p className="border-l-2 border-amber-500 pl-4 text-[15px] text-slate-700">{closedReason} Try another date.</p>
                ) : openCount === 0 ? (
                  <p className="border-l-2 border-slate-400 pl-4 text-[15px] text-slate-700">
                    No open slots left on {longFormat.format(asDate(dateISO))}. Try another date.
                  </p>
                ) : (
                  <div className="space-y-8">
                    <p className="text-[15px] text-slate-600">
                      <span className="font-semibold text-[#0B1F3A]">
                        {openCount} open slot{openCount > 1 ? "s" : ""}
                      </span>{" "}
                      on {longFormat.format(asDate(dateISO))}
                    </p>
                    {grouped.map((group) => (
                      <div key={group.key} className="grid gap-3 sm:grid-cols-[7rem_1fr]">
                        <p className="pt-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">{group.label}</p>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                          {group.items.map((s) => (
                            <button
                              key={s.startMinute}
                              type="button"
                              disabled={!s.available}
                              onClick={() => setSlot(s)}
                              aria-pressed={slot?.startMinute === s.startMinute}
                              className={cn(
                                "h-11 border text-[14px] font-semibold tabular-nums transition-colors",
                                slot?.startMinute === s.startMinute
                                  ? "border-primary bg-primary text-white"
                                  : s.available
                                    ? "border-slate-300 text-[#0B1F3A] hover:border-[#0B1F3A]"
                                    : "cursor-not-allowed border-slate-100 text-slate-300 line-through"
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
              <div className="mt-10 flex justify-end border-t border-slate-200 pt-6">
                <button
                  type="button"
                  disabled={!slot}
                  onClick={continueToDetails}
                  className="inline-flex h-12 items-center gap-2 bg-primary px-7 text-[15px] font-semibold text-white transition-colors hover:bg-[#0F4AA8] disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  Continue <ArrowRight className="size-4" aria-hidden />
                </button>
              </div>
            </section>
          ) : null}

          {/* Step 3 — patient details */}
          {step === 3 && doctor && slot && dateISO ? (
            <section aria-labelledby="step-details">
              <h2 id="step-details" className="text-[30px] font-editorial font-normal tracking-[-0.015em] text-[#0B1F3A]">Patient details</h2>
              <p className="mt-2 text-[15px] text-slate-600">
                Booking for someone else? Enter their details — the mobile number can be yours.
              </p>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="mt-8 grid gap-x-8 gap-y-7 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="firstName"
                    render={({ field }) => (
                      <FormItem className="gap-1">
                        <FormLabel className={labelClass}>First name</FormLabel>
                        <FormControl><Input autoComplete="given-name" className={fieldClass} {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="lastName"
                    render={({ field }) => (
                      <FormItem className="gap-1">
                        <FormLabel className={labelClass}>Last name</FormLabel>
                        <FormControl><Input autoComplete="family-name" className={fieldClass} {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem className="gap-1">
                        <FormLabel className={labelClass}>Mobile number</FormLabel>
                        <div className="flex items-center">
                          <span className="flex h-12 items-center border-b border-[#0B1F3A]/25 pr-3 text-[16px] text-slate-500">+91</span>
                          <FormControl>
                            <Input type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="98XXXXXXXX" className={fieldClass} {...field} />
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
                      <FormItem className="gap-1">
                        <FormLabel className={labelClass}>Email <span className="font-normal text-slate-400">(optional)</span></FormLabel>
                        <FormControl><Input type="email" autoComplete="email" className={fieldClass} {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="gender"
                    render={({ field }) => (
                      <FormItem className="gap-2">
                        <FormLabel className={labelClass}>Gender</FormLabel>
                        <div role="radiogroup" aria-label="Gender" className="grid grid-cols-3 border border-slate-300">
                          {(["FEMALE", "MALE", "OTHER"] as const).map((value) => (
                            <button
                              key={value}
                              type="button"
                              role="radio"
                              aria-checked={field.value === value}
                              onClick={() => field.onChange(value)}
                              onBlur={field.onBlur}
                              className={cn(
                                "h-11 border-r border-slate-300 text-[14px] font-semibold capitalize transition-colors last:border-r-0",
                                field.value === value ? "bg-[#0B1F3A] text-white" : "text-slate-700 hover:bg-[#F5F4EF]"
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
                      <FormItem className="gap-1">
                        <FormLabel className={labelClass}>Date of birth <span className="font-normal text-slate-400">(optional)</span></FormLabel>
                        <FormControl><Input type="date" max={days[0]?.dateISO} className={fieldClass} {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="reason"
                    render={({ field }) => (
                      <FormItem className="gap-2 sm:col-span-2">
                        <FormLabel className={labelClass}>Reason for visit <span className="font-normal text-slate-400">(optional)</span></FormLabel>
                        <FormControl>
                          <Textarea
                            rows={3}
                            placeholder="e.g. knee pain for two weeks, follow-up of blood reports"
                            className="rounded-none border-slate-300 text-[16px] shadow-none focus-visible:border-primary focus-visible:ring-0"
                            {...field}
                          />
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
                        <div className="flex items-start gap-3 border-l-2 border-primary bg-[#F5F4EF] p-4">
                          <FormControl>
                            <Checkbox
                              checked={field.value}
                              onCheckedChange={(checked) => field.onChange(checked === true)}
                              className="mt-0.5 rounded-none"
                            />
                          </FormControl>
                          <FormLabel className="text-[14px] font-normal leading-relaxed text-slate-700">
                            I confirm these details are correct and agree to be contacted about this appointment. In an emergency I will
                            call {phone ?? "the hospital"} or 112 instead of booking online.
                          </FormLabel>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {formError ? (
                    <Alert variant="destructive" className="rounded-none border-0 border-l-2 border-red-600 bg-red-50 sm:col-span-2">
                      <AlertCircle className="size-4" />
                      <AlertDescription>{formError}</AlertDescription>
                    </Alert>
                  ) : null}
                  <div className="flex flex-col-reverse gap-4 border-t border-slate-200 pt-6 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      disabled={submitting}
                      className="inline-flex items-center gap-2 text-[15px] font-semibold text-slate-600 hover:text-[#0B1F3A] disabled:opacity-50"
                    >
                      <ArrowLeft className="size-4" aria-hidden /> Back
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex h-12 items-center justify-center gap-2 bg-primary px-7 text-[15px] font-semibold text-white transition-colors hover:bg-[#0F4AA8] disabled:opacity-70"
                    >
                      {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                      {submitting ? "Confirming…" : "Confirm appointment"}
                    </button>
                  </div>
                </form>
              </Form>
            </section>
          ) : null}

          {/* Step 4 — confirmation */}
          {step === 4 && confirmation ? (
            <section aria-labelledby="step-done" className="mx-auto max-w-3xl">
              <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-700">
                <span className="flex size-6 items-center justify-center bg-emerald-600 text-white">
                  <Check className="size-4" aria-hidden />
                </span>
                Confirmed
              </p>
              <h2 id="step-done" className="mt-5 text-[36px] font-editorial font-normal leading-[1.05] tracking-[-0.015em] text-[#0B1F3A] sm:text-[48px]">
                Your appointment is booked
              </h2>
              <p className="mt-4 text-[17px] text-slate-600">
                Please arrive 15 minutes early with a photo ID, and show this appointment number at reception.
              </p>
              <p className="mt-10 border-t-2 border-[#0B1F3A] pt-5 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                Appointment no.
              </p>
              <p className="mt-2 text-[40px] font-semibold tabular-nums tracking-[-0.03em] text-primary sm:text-[52px]">
                {confirmation.appointmentNo}
              </p>
              <dl className="mt-6 grid border-t border-slate-200 text-[15px] sm:grid-cols-2 sm:gap-x-10">
                {[
                  [patientIdLabel, confirmation.patientMrn],
                  ["Patient", confirmation.patientName],
                  ["Doctor", `${confirmation.doctorName}${confirmation.speciality ? ` · ${confirmation.speciality}` : ""}`],
                  ["Date", confirmation.dateLabel],
                  ["Time", `${confirmation.timeLabel}${confirmation.room ? ` · Room ${confirmation.room}` : ""}`],
                  ["Consultation fee", `₹${confirmation.fee} — pay at reception`],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-6 border-b border-slate-200 py-3">
                    <dt className="text-slate-500">{label}</dt>
                    <dd className="text-right font-semibold text-[#0B1F3A]">{value}</dd>
                  </div>
                ))}
              </dl>
              {confirmation.isNewPatient ? (
                <p className="mt-6 border-l-2 border-primary pl-4 text-[15px] text-slate-700">
                  We have created your hospital record. Keep your {patientIdLabel} — it links every visit, report and bill.
                </p>
              ) : null}
              <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4 print:hidden">
                <Link href="/" className="inline-flex h-12 items-center bg-primary px-6 text-[15px] font-semibold text-white hover:bg-[#0F4AA8]">
                  Back to home
                </Link>
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 text-[15px] font-semibold text-[#0B1F3A] hover:text-primary">
                  <Printer className="size-4" aria-hidden /> Print
                </button>
                <button type="button" onClick={startOver} className="text-[15px] font-semibold text-[#0B1F3A] hover:text-primary">
                  Book another
                </button>
              </div>
              {phone ? (
                <p className="mt-8 text-[14px] text-slate-500">
                  Need to change or cancel? Call{" "}
                  <a className="font-semibold text-primary" href={`tel:${phone.replace(/\s/g, "")}`}>{phone}</a>.
                </p>
              ) : null}
            </section>
          ) : null}
        </div>

        {/* Summary */}
        {step < 4 ? (
          <aside className="h-fit border-t-2 border-[#0B1F3A] bg-[#F5F4EF] p-6 lg:sticky lg:top-36 lg:mt-8">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Your booking</h2>
            {doctor ? (
              <div className="mt-5 flex items-center gap-4">
                <DoctorThumb doctor={doctor} className="w-14" />
                <div className="min-w-0">
                  <p className="truncate text-[17px] font-semibold text-[#0B1F3A]">{doctor.name}</p>
                  <p className="truncate text-[14px] text-slate-600">{doctor.speciality ?? doctor.departmentName}</p>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-[15px] text-slate-500">Choose a consultant to begin.</p>
            )}
            <dl className="mt-5 divide-y divide-[#0B1F3A]/10 border-y border-[#0B1F3A]/10 text-[14px]">
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Date</dt>
                <dd className={cn("text-right font-medium", dateISO && doctor ? "text-[#0B1F3A]" : "text-slate-400")}>
                  {dateISO && doctor ? longFormat.format(asDate(dateISO)) : "Not chosen"}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Time</dt>
                <dd className={cn("font-medium tabular-nums", slot ? "text-[#0B1F3A]" : "text-slate-400")}>{slot ? slot.label : "Not chosen"}</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Consultation</dt>
                <dd className="font-semibold tabular-nums text-[#0B1F3A]">{doctor ? formatRupees(doctor.consultationFee) : "—"}</dd>
              </div>
            </dl>
            <p className="mt-4 text-[13px] leading-relaxed text-slate-500">
              No payment now — pay at reception on arrival. Free cancellation by phone.
            </p>
          </aside>
        ) : null}
      </div>
    </div>
  )
}

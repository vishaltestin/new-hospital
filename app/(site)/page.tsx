import Image from "next/image"
import Link from "next/link"
import {
  Ambulance,
  ArrowRight,
  CalendarCheck,
  CircleCheck,
  Clock,
  FileText,
  FlaskConical,
  Pill,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { QuickFind } from "@/components/site/quick-find"
import { DoctorAvatar, DoctorCard, SectionHeading, SpecialityIcon } from "@/components/site/site-bits"
import {
  getNextAvailableSlots,
  getPublicDepartments,
  getPublicDoctors,
  getSiteInfo,
  getSiteStats,
} from "@/lib/public/site"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "DigitalFueled Multispeciality Hospital — Book a specialist online",
  description:
    "Specialist clinics, diagnostics and 24×7 emergency care in South Delhi. See real-time doctor availability and book your OPD visit online.",
}

const SERVICES = [
  { icon: Ambulance, title: "24×7 Emergency", text: "Triage on arrival, resuscitation bays and an ambulance fleet on call." },
  { icon: FlaskConical, title: "Laboratory & imaging", text: "Pathology, X-ray, ultrasound and CT with same-day reports for most tests." },
  { icon: Pill, title: "In-house pharmacy", text: "Prescriptions filled on site, with batch-tracked stock you can trust." },
  { icon: ShieldCheck, title: "Insurance & cashless", text: "Pre-authorisation desk for leading insurers and TPAs." },
  { icon: FileText, title: "Patient portal", text: "Appointments, lab reports and bills — available online after your visit." },
  { icon: Stethoscope, title: "Inpatient care", text: "General wards, private rooms and a critical-care unit with round-the-clock cover." },
]

export default async function HomePage() {
  const [site, stats, departments, doctors, nextSlots] = await Promise.all([
    getSiteInfo(),
    getSiteStats(),
    getPublicDepartments(),
    getPublicDoctors(),
    getNextAvailableSlots(3),
  ])
  const clinicalWithDoctors = departments.filter((d) => d.doctorCount > 0)

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50/70 to-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 pb-12 pt-10 sm:px-6 md:pt-16 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pb-20">
          <div className="flex min-w-0 flex-col justify-center">
            <p className="inline-flex w-fit items-center gap-2 rounded-full border border-blue-100 bg-white px-3 py-1 text-[13px] font-medium text-slate-700">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
              Online booking open · live doctor availability
            </p>
            <h1 className="mt-5 text-4xl font-semibold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">
              Specialist care in South Delhi, <span className="text-primary">booked in a minute.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">
              See which consultants are free today, pick a time that suits you, and walk in to a doctor who is expecting you.
              No phone queues, no waiting for a call back.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-12 px-6 text-[15px]">
                <Link href="/book">
                  <CalendarCheck className="size-5" aria-hidden />
                  Book an appointment
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 bg-white px-6 text-[15px]">
                <Link href="/our-doctors">Find a doctor</Link>
              </Button>
            </div>
            {stats ? (
              <dl className="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t pt-6 sm:gap-6">
                <div>
                  <dt className="text-sm text-slate-500">Consultants</dt>
                  <dd className="mt-1 text-2xl font-semibold text-slate-900">{stats.doctors}</dd>
                </div>
                <div>
                  <dt className="text-sm text-slate-500">Specialities</dt>
                  <dd className="mt-1 text-2xl font-semibold text-slate-900">{stats.specialities}</dd>
                </div>
                <div>
                  <dt className="text-sm text-slate-500">Inpatient beds</dt>
                  <dd className="mt-1 text-2xl font-semibold text-slate-900">{stats.beds}</dd>
                </div>
              </dl>
            ) : null}
          </div>

          <div className="relative min-w-0">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-slate-100 shadow-xl shadow-slate-900/10 lg:aspect-auto lg:h-full lg:min-h-[460px]">
              <Image
                src="/site/hero.jpg"
                alt="A consultant greeting a patient and his daughter in the hospital's reception"
                fill
                priority
                sizes="(min-width: 1024px) 600px, 100vw"
                className="object-cover"
              />
            </div>
            {nextSlots.length ? (
              <div className="relative -mt-16 ml-4 mr-4 rounded-xl border bg-white p-4 shadow-lg shadow-slate-900/10 sm:absolute sm:bottom-5 sm:left-5 sm:m-0 sm:w-[330px]">
                <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Clock className="size-4 text-primary" aria-hidden />
                  Next available appointments
                </p>
                <ul className="mt-3 divide-y">
                  {nextSlots.map((slot) => (
                    <li key={slot.doctorId}>
                      <Link
                        href={`/book?doctor=${slot.doctorId}&date=${slot.dateISO}`}
                        className="flex items-center gap-3 py-2.5 hover:text-primary"
                      >
                        <DoctorAvatar name={slot.doctorName} initials={slot.initials} className="size-9 text-xs ring-2" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{slot.doctorName}</span>
                          <span className="block truncate text-xs text-slate-500">{slot.speciality}</span>
                        </span>
                        <span className="text-right text-xs">
                          <span className="block font-semibold text-emerald-700">{slot.dayLabel}</span>
                          <span className="block text-slate-500">{slot.timeLabel}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>

        <div className="mx-auto max-w-5xl px-4 pb-14 sm:px-6">
          <QuickFind
            departments={clinicalWithDoctors.map((d) => ({ id: d.id, name: d.name }))}
            doctors={doctors.map((d) => ({ id: d.id, name: d.name, departmentId: d.departmentId, speciality: d.speciality }))}
          />
        </div>
      </section>

      {/* Specialities */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-20">
        <SectionHeading
          eyebrow="Specialities"
          title="Departments built around how you actually get ill"
          description="From a first fever consult to a planned knee replacement, each department has its own consultants, nursing team and diagnostics close at hand."
          action={{ href: "/specialities", label: "All specialities" }}
        />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {departments.slice(0, 8).map((department) => (
            <Link
              key={department.id}
              href={department.doctorCount ? `/book?speciality=${department.id}` : `/specialities#${department.code.toLowerCase()}`}
              className="group rounded-xl border bg-white p-5 transition hover:border-primary/40 hover:shadow-md"
            >
              <span className="flex size-11 items-center justify-center rounded-lg bg-blue-50 text-primary">
                <SpecialityIcon code={department.code} className="size-5" />
              </span>
              <h3 className="mt-4 font-semibold text-slate-900 group-hover:text-primary">{department.name}</h3>
              <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-slate-600">{department.description}</p>
              <p className="mt-3 text-[13px] font-medium text-slate-500">
                {department.doctorCount
                  ? `${department.doctorCount} consultant${department.doctorCount > 1 ? "s" : ""} · Book online`
                  : department.location}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* Doctors */}
      <section className="border-y bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-20">
          <SectionHeading
            eyebrow="Our consultants"
            title="Meet the doctors you will see"
            description="Every consultant publishes their clinic days and fees up front. What you book is what you get."
            action={{ href: "/our-doctors", label: "All doctors" }}
          />
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {doctors.slice(0, 6).map((doctor) => (
              <DoctorCard key={doctor.id} doctor={doctor} />
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-20">
        <SectionHeading eyebrow="Online booking" title="Three steps, about a minute" />
        <ol className="mt-10 grid gap-5 md:grid-cols-3">
          {[
            { icon: Stethoscope, title: "Choose a doctor", text: "Filter by speciality and compare clinic days and consultation fees." },
            { icon: Clock, title: "Pick a live slot", text: "Only genuinely open times are shown — a slot is held for you the moment you confirm." },
            { icon: UserRound, title: "Walk in on time", text: "Get your appointment number instantly. Pay at reception when you arrive." },
          ].map((step, index) => (
            <li key={step.title} className="relative rounded-xl border bg-white p-6">
              <span className="absolute right-5 top-5 text-4xl font-semibold text-slate-100" aria-hidden>
                0{index + 1}
              </span>
              <span className="flex size-11 items-center justify-center rounded-lg bg-primary text-white">
                <step.icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-4 text-lg font-semibold text-slate-900">{step.title}</h3>
              <p className="mt-1.5 text-[15px] leading-relaxed text-slate-600">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Services */}
      <section className="border-t bg-white">
        <div className="mx-auto grid grid-cols-1 max-w-7xl gap-12 px-4 py-16 sm:px-6 md:py-20 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <SectionHeading
              eyebrow="Under one roof"
              title="Everything a visit needs, without crossing town"
              description="Consultation, tests, medicines and billing happen in the same building, on the same record — so your doctor sees your results as soon as they are ready."
            />
            <ul className="mt-6 space-y-2.5 text-[15px] text-slate-700">
              {["One hospital ID across every visit", "Reports and bills in the patient portal", "Transparent, itemised GST invoices"].map((item) => (
                <li key={item} className="flex items-center gap-2.5">
                  <CircleCheck className="size-5 text-emerald-600" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="grid gap-px overflow-hidden rounded-xl border bg-slate-200 sm:grid-cols-2">
            {SERVICES.map((service) => (
              <div key={service.title} className="bg-white p-6">
                <service.icon className="size-6 text-primary" aria-hidden />
                <h3 className="mt-3 font-semibold text-slate-900">{service.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{service.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="px-4 pb-16 sm:px-6 md:pb-20">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 rounded-2xl bg-primary px-6 py-10 text-white sm:px-10 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Need to see a specialist this week?</h2>
            <p className="mt-2 max-w-xl text-blue-100">
              Book online in a minute, or call {site?.phone ?? "the front desk"} and our team will find you a slot.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" variant="secondary" className="h-12 bg-white px-6 text-primary hover:bg-blue-50">
              <Link href="/book">
                Book appointment
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
            {site?.phone ? (
              <Button asChild size="lg" variant="outline" className="h-12 border-white/40 bg-transparent px-6 text-white hover:bg-white/10 hover:text-white">
                <a href={`tel:${site.phone.replace(/\s/g, "")}`}>Call {site.phone}</a>
              </Button>
            ) : null}
          </div>
        </div>
      </section>
    </>
  )
}

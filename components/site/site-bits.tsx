import Link from "next/link"
import {
  Activity,
  ArrowRight,
  Baby,
  Bone,
  CalendarDays,
  Droplet,
  FlaskConical,
  HeartPulse,
  ScanLine,
  Scissors,
  Siren,
  Stethoscope,
  type LucideIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import type { PublicDoctor } from "@/lib/public/site"
import { cn } from "@/lib/utils"

const SPECIALITY_ICONS: Record<string, LucideIcon> = {
  CARD: HeartPulse,
  GENMED: Stethoscope,
  ORTHO: Bone,
  PAED: Baby,
  SURG: Scissors,
  EMER: Siren,
  ICU: Activity,
  LAB: FlaskConical,
  RAD: ScanLine,
  BLOOD: Droplet,
}

export function SpecialityIcon({ code, className }: { code: string; className?: string }) {
  const Icon = SPECIALITY_ICONS[code] ?? Stethoscope
  return <Icon className={className} aria-hidden />
}

const AVATAR_TONES = [
  "bg-blue-50 text-blue-700 ring-blue-100",
  "bg-sky-50 text-sky-700 ring-sky-100",
  "bg-indigo-50 text-indigo-700 ring-indigo-100",
  "bg-teal-50 text-teal-700 ring-teal-100",
  "bg-slate-100 text-slate-700 ring-slate-200",
]

export function DoctorAvatar({
  name,
  initials,
  className,
}: {
  name: string
  initials: string
  className?: string
}) {
  const tone = AVATAR_TONES[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % AVATAR_TONES.length]
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-14 shrink-0 items-center justify-center rounded-full text-base font-semibold ring-4",
        tone,
        className
      )}
    >
      {initials}
    </span>
  )
}

export function formatRupees(amount: number) {
  return `₹${amount.toLocaleString("en-IN")}`
}

export function DoctorCard({ doctor }: { doctor: PublicDoctor }) {
  return (
    <article className="group flex h-full flex-col rounded-xl border bg-white p-5 transition-shadow hover:shadow-md">
      <div className="flex items-start gap-4">
        <DoctorAvatar name={doctor.name} initials={doctor.initials} />
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">
            <Link href={`/our-doctors/${doctor.id}`} className="hover:text-primary">
              {doctor.name}
            </Link>
          </h3>
          <p className="text-sm text-primary">{doctor.speciality ?? doctor.departmentName}</p>
          {doctor.qualifications ? (
            <p className="mt-0.5 text-[13px] leading-snug text-slate-500">{doctor.qualifications}</p>
          ) : null}
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-[13px]">
        <div>
          <dt className="text-slate-500">Clinic days</dt>
          <dd className="mt-0.5 font-medium text-slate-800">{doctor.clinicDays}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Consultation</dt>
          <dd className="mt-0.5 font-medium text-slate-800">{formatRupees(doctor.consultationFee)}</dd>
        </div>
      </dl>
      <div className="mt-auto flex items-center gap-2 pt-4">
        {doctor.isAccepting ? (
          <Button asChild className="flex-1">
            <Link href={`/book?doctor=${doctor.id}`}>
              <CalendarDays className="size-4" aria-hidden />
              Book visit
            </Link>
          </Button>
        ) : (
          <Button className="flex-1" disabled>
            Not taking bookings
          </Button>
        )}
        <Button asChild variant="outline">
          <Link href={`/our-doctors/${doctor.id}`}>Profile</Link>
        </Button>
      </div>
    </article>
  )
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  eyebrow?: string
  title: string
  description?: string
  action?: { href: string; label: string }
  className?: string
}) {
  return (
    <div className={cn("flex flex-col gap-4 md:flex-row md:items-end md:justify-between", className)}>
      <div className="max-w-2xl">
        {eyebrow ? <p className="text-sm font-semibold text-primary">{eyebrow}</p> : null}
        <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{title}</h2>
        {description ? <p className="mt-3 text-[15px] leading-relaxed text-slate-600">{description}</p> : null}
      </div>
      {action ? (
        <Link href={action.href} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          {action.label}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </div>
  )
}

export function PageIntro({ eyebrow, title, description, children }: {
  eyebrow?: string
  title: string
  description?: string
  children?: React.ReactNode
}) {
  return (
    <section className="border-b bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 md:py-16">
        {eyebrow ? <p className="text-sm font-semibold text-primary">{eyebrow}</p> : null}
        <h1 className="mt-2 max-w-3xl text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">{title}</h1>
        {description ? <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600">{description}</p> : null}
        {children}
      </div>
    </section>
  )
}

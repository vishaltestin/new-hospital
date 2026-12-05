import Image from "next/image"
import Link from "next/link"
import { ArrowRight, ArrowUpRight } from "lucide-react"

import type { PublicDoctor } from "@/lib/public/site"
import { cn } from "@/lib/utils"

/*
 * Editorial primitives for the public website.
 *
 * The look is institutional rather than "app": typography and a ruled grid do
 * the work that cards, shadows and pills do in a template. One ink colour,
 * one paper tone, the brand blue as the only accent, square corners.
 */

export const INK = "#0B1F3A"

export function formatRupees(amount: number) {
  return `₹${amount.toLocaleString("en-IN")}`
}

export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-[1240px] px-5 sm:px-8", className)}>{children}</div>
}

/** "01 — Specialities": numbered small-caps label with a short blue rule. */
export function Kicker({ index, children, className, tone = "ink" }: {
  index?: string
  children: React.ReactNode
  className?: string
  tone?: "ink" | "light"
}) {
  return (
    <p
      className={cn(
        "flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.2em]",
        tone === "ink" ? "text-slate-500" : "text-white/60",
        className
      )}
    >
      <span aria-hidden className="h-px w-8 bg-primary" />
      {index ? <span className={tone === "ink" ? "text-primary" : "text-white"}>{index}</span> : null}
      <span>{children}</span>
    </p>
  )
}

/** Display headline: large, tight, ink. */
export function Display({ as: Tag = "h2", className, children }: {
  as?: "h1" | "h2" | "h3"
  className?: string
  children: React.ReactNode
}) {
  return (
    <Tag
      className={cn(
        "text-balance font-editorial font-normal tracking-[-0.015em] text-[#0B1F3A]",
        Tag === "h1" ? "text-[42px] leading-[1.02] sm:text-[60px] lg:text-[72px]" : "text-[34px] leading-[1.06] sm:text-[46px]",
        className
      )}
    >
      {children}
    </Tag>
  )
}

/** Section opener: a heavy ink rule, kicker, headline and an optional aside. */
export function SectionHead({ index, kicker, title, lede, action, className }: {
  index?: string
  kicker: string
  title: string
  lede?: string
  action?: { href: string; label: string }
  className?: string
}) {
  return (
    <header className={cn("border-t-2 border-[#0B1F3A] pt-6", className)}>
      <div className="grid gap-6 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-7">
          <Kicker index={index}>{kicker}</Kicker>
          <Display className="mt-5">{title}</Display>
        </div>
        <div className="flex flex-col justify-end gap-5 lg:col-span-5">
          {lede ? <p className="text-[17px] leading-relaxed text-slate-600">{lede}</p> : null}
          {action ? <TextLink href={action.href}>{action.label}</TextLink> : null}
        </div>
      </div>
    </header>
  )
}

/** Underlined text link with an arrow — the site's secondary action. */
export function TextLink({ href, children, className, tone = "ink" }: {
  href: string
  children: React.ReactNode
  className?: string
  tone?: "ink" | "light"
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex w-fit items-center gap-2 border-b pb-1 text-[15px] font-semibold transition-colors",
        tone === "ink"
          ? "border-[#0B1F3A]/25 text-[#0B1F3A] hover:border-primary hover:text-primary"
          : "border-white/40 text-white hover:border-white",
        className
      )}
    >
      {children}
      <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  )
}

/** Square primary action. */
export function PrimaryLink({ href, children, className, size = "lg" }: {
  href: string
  children: React.ReactNode
  className?: string
  size?: "md" | "lg"
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center justify-center gap-2 bg-primary font-semibold text-white transition-colors hover:bg-[#0F4AA8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        size === "lg" ? "h-12 px-6 text-[15px]" : "h-10 px-4 text-sm",
        className
      )}
    >
      {children}
    </Link>
  )
}

/** Page masthead used by every inner page. */
export function PageIntro({ kicker, title, lede, children, className }: {
  kicker: string
  title: string
  lede?: string
  children?: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn("border-b border-slate-200 bg-[#F5F4EF]", className)}>
      <Container className="pb-12 pt-12 md:pb-16 md:pt-16">
        <Kicker>{kicker}</Kicker>
        <div className="mt-6 grid gap-8 lg:grid-cols-12 lg:gap-10">
          <Display as="h1" className="lg:col-span-8">{title}</Display>
          {lede ? (
            <p className="self-end text-[17px] leading-relaxed text-slate-600 lg:col-span-4">{lede}</p>
          ) : null}
        </div>
        {children}
      </Container>
    </section>
  )
}

/** Portrait with a monogram fallback when no photograph is on file. */
export function DoctorPortrait({ doctor, className, sizes = "(min-width: 1024px) 380px, 50vw", priority }: {
  doctor: Pick<PublicDoctor, "name" | "initials" | "photo">
  className?: string
  sizes?: string
  priority?: boolean
}) {
  return (
    <div className={cn("relative aspect-[4/5] overflow-hidden bg-[#E9E7E0]", className)}>
      {doctor.photo ? (
        <Image
          src={doctor.photo}
          alt={`Portrait of ${doctor.name}`}
          fill
          sizes={sizes}
          priority={priority}
          className="object-cover object-top"
        />
      ) : (
        <span
          aria-hidden
          className="absolute inset-0 flex items-center justify-center text-[clamp(1.5rem,6vw,4rem)] font-editorial font-normal tracking-[-0.015em] text-[#0B1F3A]/30"
        >
          {doctor.initials}
        </span>
      )}
    </div>
  )
}

/** Small square portrait for lists and the booking flow. */
export function DoctorThumb({ doctor, className }: {
  doctor: Pick<PublicDoctor, "name" | "initials" | "photo">
  className?: string
}) {
  return (
    <span className={cn("relative block aspect-[4/5] w-12 shrink-0 overflow-hidden bg-[#E9E7E0]", className)} aria-hidden>
      {doctor.photo ? (
        <Image src={doctor.photo} alt="" fill sizes="96px" className="object-cover object-top" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-[#0B1F3A]/40">
          {doctor.initials}
        </span>
      )}
    </span>
  )
}

/** Directory entry: portrait, name, speciality, a ruled fact table and actions. */
export function DoctorEntry({ doctor, priority }: { doctor: PublicDoctor; priority?: boolean }) {
  return (
    <article className="group flex h-full flex-col">
      <Link href={`/our-doctors/${doctor.id}`} className="block" tabIndex={-1} aria-hidden>
        <DoctorPortrait doctor={doctor} priority={priority} className="transition-opacity group-hover:opacity-95" />
      </Link>
      <div className="mt-5 flex flex-1 flex-col">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
          {doctor.departmentName ?? "Consultant"}
        </p>
        <h3 className="mt-2 font-editorial text-[25px] font-normal leading-tight tracking-[-0.01em] text-[#0B1F3A]">
          <Link href={`/our-doctors/${doctor.id}`} className="hover:text-primary">
            {doctor.name}
          </Link>
        </h3>
        <p className="mt-1 text-[15px] text-slate-600">{doctor.speciality}</p>
        {doctor.qualifications ? (
          <p className="mt-1 text-[13px] leading-snug text-slate-500">{doctor.qualifications}</p>
        ) : null}
        <dl className="mt-4 divide-y divide-slate-200 border-y border-slate-200 text-[14px]">
          <div className="flex justify-between gap-4 py-2.5">
            <dt className="text-slate-500">Clinic days</dt>
            <dd className="text-right font-medium text-[#0B1F3A]">{doctor.clinicDays}</dd>
          </div>
          <div className="flex justify-between gap-4 py-2.5">
            <dt className="text-slate-500">Consultation</dt>
            <dd className="font-medium tabular-nums text-[#0B1F3A]">{formatRupees(doctor.consultationFee)}</dd>
          </div>
        </dl>
        <div className="mt-auto flex items-center justify-between gap-4 pt-4">
          {doctor.isAccepting ? (
            <Link
              href={`/book?doctor=${doctor.id}`}
              className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-primary hover:underline"
            >
              Book a visit <ArrowRight className="size-4" aria-hidden />
            </Link>
          ) : (
            <span className="text-sm text-slate-500">Not taking online bookings</span>
          )}
          <Link
            href={`/our-doctors/${doctor.id}`}
            className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-[#0B1F3A]"
          >
            Profile <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>
    </article>
  )
}

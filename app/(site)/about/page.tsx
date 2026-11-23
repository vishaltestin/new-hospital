import Image from "next/image"
import Link from "next/link"
import { HeartHandshake, Microscope, ShieldCheck, Timer } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PageIntro } from "@/components/site/site-bits"
import { getSiteStats } from "@/lib/public/site"

export const dynamic = "force-dynamic"
export const metadata = { title: "About — DigitalFueled Multispeciality Hospital" }

const PRINCIPLES = [
  { icon: Timer, title: "Your time matters", text: "Appointments run to a published schedule, and live availability means you only book slots that genuinely exist." },
  { icon: ShieldCheck, title: "Safety by design", text: "Allergy checks at prescribing, barcode-tracked medicines and blood products, and a full audit trail on every record." },
  { icon: Microscope, title: "Answers, faster", text: "Lab and imaging sit next to our clinics, so most results reach your doctor the same day." },
  { icon: HeartHandshake, title: "Clear about costs", text: "Consultation fees are published, estimates come before admission, and every invoice is itemised." },
]

export default async function AboutPage() {
  const stats = await getSiteStats()
  return (
    <>
      <PageIntro
        eyebrow="About us"
        title="A neighbourhood hospital with specialist depth"
        description="DigitalFueled Multispeciality Hospital serves South Delhi with consultant-led outpatient clinics, inpatient wards, critical care and a round-the-clock emergency department."
      />
      <section className="mx-auto grid grid-cols-1 max-w-7xl gap-10 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-2 lg:items-center">
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-slate-100">
          <Image src="/site/hero.jpg" alt="Hospital reception and waiting area" fill sizes="(min-width: 1024px) 600px, 100vw" className="object-cover" />
        </div>
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Care that is organised around the patient</h2>
          <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-slate-600">
            <p>
              Every visit — consultation, tests, prescriptions, admission and billing — is recorded on a single hospital ID. Your doctor sees your
              history the moment you sit down, and you can follow appointments, reports and bills from the patient portal.
            </p>
            <p>
              Our consultants hold dedicated clinic sessions each week and publish their fees in advance. When you need more than an outpatient
              visit, the same team follows you into the ward, theatre or ICU.
            </p>
          </div>
          {stats ? (
            <dl className="mt-8 grid grid-cols-3 gap-4">
              {[
                ["Consultants", stats.doctors],
                ["Specialities", stats.specialities],
                ["Beds", stats.beds],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border bg-slate-50 p-4">
                  <dt className="text-sm text-slate-500">{label}</dt>
                  <dd className="mt-1 text-2xl font-semibold text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </section>
      <section className="border-t bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">What we hold ourselves to</h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PRINCIPLES.map((item) => (
              <div key={item.title} className="rounded-xl border bg-white p-6">
                <item.icon className="size-6 text-primary" aria-hidden />
                <h3 className="mt-3 font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.text}</p>
              </div>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link href="/book">Book an appointment</Link></Button>
            <Button asChild size="lg" variant="outline" className="bg-white"><Link href="/our-doctors">Meet our doctors</Link></Button>
          </div>
        </div>
      </section>
    </>
  )
}

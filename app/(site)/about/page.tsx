import Image from "next/image"
import { ArrowRight } from "lucide-react"

import { Container, Kicker, PageIntro, PrimaryLink, TextLink } from "@/components/site/site-bits"
import { SITE_PHOTOS } from "@/lib/public/media"
import { getSiteStats } from "@/lib/public/site"

export const dynamic = "force-dynamic"
export const metadata = { title: "About — DigitalFueled Multispeciality Hospital" }

const PRINCIPLES = [
  {
    title: "Your time matters",
    text: "Clinics run to a published schedule, and online booking only offers slots that genuinely exist. When you arrive, your doctor is expecting you.",
  },
  {
    title: "Safety is designed in",
    text: "Allergy checks at prescribing, batch-tracked medicines and blood, two-person verification of lab results, and a full audit trail on every record.",
  },
  {
    title: "Answers, sooner",
    text: "The laboratory and imaging sit beside the clinics, on the same record. Most results reach your consultant on the day of the test.",
  },
  {
    title: "Clear about cost",
    text: "Consultation fees are published, planned procedures come with a written estimate, and every invoice is itemised with GST.",
  },
]

export default async function AboutPage() {
  const stats = await getSiteStats()
  return (
    <>
      <PageIntro
        kicker="About the hospital"
        title="A neighbourhood hospital with specialist depth"
        lede="DigitalFueled Multispeciality Hospital serves South Delhi with consultant-led clinics, inpatient wards, critical care and a 24-hour emergency department."
      />

      {/* Long-form introduction */}
      <Container className="grid gap-12 py-20 md:py-24 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <div className="relative aspect-[4/5] overflow-hidden bg-slate-100">
            <Image src={SITE_PHOTOS.corridor.src} alt={SITE_PHOTOS.corridor.alt} fill sizes="(min-width: 1024px) 460px, 100vw" className="object-cover" />
          </div>
        </div>
        <div className="lg:col-span-7">
          <p className="font-editorial text-[26px] font-normal leading-[1.35] text-[#0B1F3A] sm:text-[32px]">
            Every part of a visit — the consultation, tests, prescriptions, admission and the bill — is recorded on a single
            hospital ID. Your doctor sees your history the moment you sit down.
          </p>
          <div className="mt-10 grid gap-8 text-[16px] leading-relaxed text-slate-600 md:grid-cols-2">
            <p>
              Our consultants hold dedicated clinic sessions each week and publish their fees in advance. When you need more than
              an outpatient visit, the same team follows you into the ward, the operating theatre or intensive care.
            </p>
            <p>
              After your visit, the patient portal shows your upcoming appointments, verified reports and itemised bills. Reports
              appear only once a senior colleague has checked them — never a draft.
            </p>
          </div>

          {stats ? (
            <dl className="mt-14 grid grid-cols-3 border-t-2 border-[#0B1F3A]">
              {[
                ["Consultants", stats.doctors],
                ["Departments", stats.specialities],
                ["Inpatient beds", stats.beds],
              ].map(([label, value]) => (
                <div key={label} className="border-r border-slate-200 py-6 pr-4 last:border-r-0 [&:not(:first-child)]:pl-6">
                  <dd className="font-editorial text-[48px] font-normal leading-none text-[#0B1F3A] tabular-nums sm:text-[64px]">
                    {value}
                  </dd>
                  <dt className="mt-3 text-[13px] text-slate-500">{label}</dt>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </Container>

      {/* Principles */}
      <section className="bg-[#F5F4EF] py-20 md:py-24">
        <Container>
          <div className="border-t-2 border-[#0B1F3A] pt-6">
            <Kicker>What we hold ourselves to</Kicker>
          </div>
          <ol className="mt-10 grid gap-x-10 md:grid-cols-2">
            {PRINCIPLES.map((item, index) => (
              <li key={item.title} className="grid grid-cols-[3rem_1fr] border-b border-[#0B1F3A]/15 py-8">
                <span className="text-[13px] font-semibold tabular-nums text-primary">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <h2 className="text-[24px] font-editorial font-medium tracking-[-0.01em] text-[#0B1F3A]">{item.title}</h2>
                  <p className="mt-2 text-[16px] leading-relaxed text-slate-600">{item.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-5">
            <PrimaryLink href="/book">
              Book an appointment <ArrowRight className="size-4" aria-hidden />
            </PrimaryLink>
            <TextLink href="/our-doctors">Meet our consultants</TextLink>
          </div>
        </Container>
      </section>

      <div className="relative h-[360px] bg-slate-100 md:h-[480px]">
        <Image src={SITE_PHOTOS.ward.src} alt={SITE_PHOTOS.ward.alt} fill sizes="100vw" className="object-cover" />
      </div>
    </>
  )
}

import Image from "next/image"
import Link from "next/link"
import { ArrowRight, ArrowUpRight } from "lucide-react"

import { QuickFind } from "@/components/site/quick-find"
import {
  Container,
  DoctorEntry,
  DoctorThumb,
  Kicker,
  PrimaryLink,
  SectionHead,
  TextLink,
} from "@/components/site/site-bits"
import { SITE_PHOTOS } from "@/lib/public/media"
import {
  getNextAvailableSlots,
  getOpdStatus,
  getPublicDepartments,
  getPublicDoctors,
  getSiteInfo,
  getSiteStats,
} from "@/lib/public/site"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "DigitalFueled Multispeciality Hospital — Lajpat Nagar, New Delhi",
  description:
    "Consultant-led outpatient clinics, inpatient care, diagnostics and a 24-hour emergency department in South Delhi. See live availability and book online.",
}

const VISIT_STEPS = [
  {
    title: "Book a time",
    text: "Choose a consultant and a slot online, or call the front desk. You receive an appointment number straight away.",
  },
  {
    title: "Arrive fifteen minutes early",
    text: "Bring a photo ID and any old reports. Reception confirms your details and gives you a token for the clinic queue.",
  },
  {
    title: "See your consultant",
    text: "Your doctor sees your full history on one hospital record — earlier visits, results and prescriptions.",
  },
  {
    title: "Tests and medicines on site",
    text: "Sample collection, imaging and the pharmacy are in the same building. Most results reach your doctor the same day.",
  },
  {
    title: "Reports and bills online",
    text: "Verified reports and itemised GST invoices appear in your patient portal once they are ready.",
  },
]

export default async function HomePage() {
  const [site, stats, departments, doctors, nextSlots] = await Promise.all([
    getSiteInfo(),
    getSiteStats(),
    getPublicDepartments(),
    getPublicDoctors(),
    getNextAvailableSlots(3),
  ])
  const opd = getOpdStatus(site?.timezone ?? "Asia/Kolkata")
  const clinical = departments.filter((d) => d.doctorCount > 0)
  const tel = site?.phone?.replace(/\s/g, "")
  const next = nextSlots[0]
  const nextDoctor = next ? doctors.find((d) => d.id === next.doctorId) : undefined

  return (
    <>
      {/* ─── Masthead ─────────────────────────────────────────────── */}
      <section className="bg-white">
        <Container className="grid gap-10 pb-14 pt-12 md:pt-16 lg:grid-cols-12 lg:gap-12 lg:pb-20">
          <div className="flex flex-col lg:col-span-7">
            <Kicker>Lajpat Nagar · New Delhi</Kicker>
            <h1 className="mt-7 text-balance text-[46px] font-editorial font-normal leading-[0.98] tracking-[-0.02em] text-[#0B1F3A] sm:text-[68px] lg:text-[84px]">
              Consultant-led care, close to home.
            </h1>
            <p className="mt-8 max-w-[34rem] text-[18px] leading-relaxed text-slate-600">
              {stats?.specialities ?? "Ten"} departments, a 24-hour emergency service and {stats?.beds ?? "our"} inpatient beds in
              one building on Ring Road. Every consultant publishes their clinic days and fees, and you can book a real
              slot online.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-5">
              <PrimaryLink href="/book">
                Book an appointment <ArrowRight className="size-4" aria-hidden />
              </PrimaryLink>
              <TextLink href="/our-doctors">Find a doctor</TextLink>
            </div>
            <div className="mt-auto pt-14">
              <QuickFind
                departments={clinical.map((d) => ({ id: d.id, name: d.name }))}
                doctors={doctors.map((d) => ({ id: d.id, name: d.name, departmentId: d.departmentId, speciality: d.speciality }))}
              />
            </div>
          </div>
          <figure className="relative lg:col-span-5">
            <div className="relative aspect-[4/5] overflow-hidden bg-slate-100 lg:aspect-auto lg:h-full lg:min-h-[640px]">
              <Image
                src={SITE_PHOTOS.building.src}
                alt={SITE_PHOTOS.building.alt}
                fill
                priority
                sizes="(min-width: 1024px) 480px, 100vw"
                className="object-cover"
              />
            </div>
          </figure>
        </Container>
      </section>

      {/* ─── Today at the hospital (live) ─────────────────────────── */}
      <section aria-labelledby="today" className="border-y border-[#0B1F3A] bg-[#F5F4EF]">
        <Container>
          <h2 id="today" className="sr-only">Today at the hospital</h2>
          <dl className="grid divide-y divide-[#0B1F3A]/15 md:grid-cols-4 md:divide-x md:divide-y-0">
            <LedgerCell label="Outpatient clinics" className="md:pl-0">
              <span className="flex items-center gap-2">
                <span className={cn("size-2 rounded-full", opd.open ? "bg-emerald-600" : "bg-slate-400")} aria-hidden />
                {opd.headline}
              </span>
              <span className="mt-1 block text-[14px] font-normal text-slate-600">{opd.detail}</span>
            </LedgerCell>
            <LedgerCell label="Next free consultant">
              {next ? (
                <Link href={`/book?doctor=${next.doctorId}&date=${next.dateISO}`} className="group flex items-center gap-3">
                  {nextDoctor ? <DoctorThumb doctor={nextDoctor} className="w-9" /> : null}
                  <span className="min-w-0">
                    <span className="block truncate group-hover:text-primary">{next.doctorName}</span>
                    <span className="block text-[14px] font-normal text-slate-600">
                      {next.dayLabel}, {next.timeLabel}
                    </span>
                  </span>
                </Link>
              ) : (
                <>
                  Call the front desk
                  <span className="mt-1 block text-[14px] font-normal text-slate-600">We will find you a time</span>
                </>
              )}
            </LedgerCell>
            <LedgerCell label="Emergency">
              Open 24 hours
              <span className="mt-1 block text-[14px] font-normal text-slate-600">
                {site?.phone ? (
                  <a href={`tel:${tel}`} className="tabular-nums hover:text-primary">{site.phone}</a>
                ) : (
                  "Walk in, no appointment"
                )}
              </span>
            </LedgerCell>
            <LedgerCell label="At the hospital">
              {stats?.doctors ?? 0} consultants
              <span className="mt-1 block text-[14px] font-normal text-slate-600">
                {stats?.specialities ?? 0} departments · {stats?.beds ?? 0} beds
              </span>
            </LedgerCell>
          </dl>
        </Container>
      </section>

      {/* ─── 01 Specialities — an index, not a grid of tiles ──────── */}
      <section className="py-20 md:py-28">
        <Container>
          <SectionHead
            index="01"
            kicker="Specialities"
            title="Departments and services"
            lede="Each clinical department runs its own outpatient clinics and shares one patient record with our laboratory, imaging and pharmacy."
            action={{ href: "/specialities", label: "All departments" }}
          />
          <ol className="mt-12 border-t border-slate-200">
            {departments.slice(0, 8).map((department, index) => (
              <li key={department.id} className="border-b border-slate-200">
                <Link
                  href={department.doctorCount ? `/book?speciality=${department.id}` : `/specialities#${department.code.toLowerCase()}`}
                  className="group grid grid-cols-[2.5rem_1fr] items-baseline gap-x-4 py-6 md:grid-cols-[4rem_minmax(0,18rem)_1fr_10rem_2rem] md:gap-x-8"
                >
                  <span className="text-[13px] font-semibold tabular-nums text-slate-400">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="font-editorial text-[24px] font-normal tracking-[-0.01em] text-[#0B1F3A] transition-colors group-hover:text-primary md:text-[28px]">
                    {department.name}
                  </span>
                  <span className="col-start-2 mt-1 line-clamp-2 text-[15px] leading-relaxed text-slate-600 md:col-start-auto md:mt-0">
                    {department.description}
                  </span>
                  <span className="col-start-2 mt-2 text-[13px] font-medium text-slate-500 md:col-start-auto md:mt-0 md:text-right">
                    {department.doctorCount
                      ? `${department.doctorCount} consultant${department.doctorCount > 1 ? "s" : ""}`
                      : department.code === "EMER"
                        ? "Open 24 hours"
                        : "Referral service"}
                  </span>
                  <ArrowUpRight
                    className="hidden size-5 self-center justify-self-end text-slate-300 transition-colors group-hover:text-primary md:block"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* ─── 02 Consultants ────────────────────────────────────────── */}
      <section className="bg-[#F5F4EF] py-20 md:py-28">
        <Container>
          <SectionHead
            index="02"
            kicker="Consultants"
            title="The doctors you will see"
            lede="Clinic days and consultation fees are published for every consultant, so what you book is what you get."
            action={{ href: "/our-doctors", label: "All consultants" }}
          />
          <div className="mt-14 grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
            {doctors.slice(0, 6).map((doctor) => (
              <DoctorEntry key={doctor.id} doctor={doctor} />
            ))}
          </div>
        </Container>
      </section>

      {/* ─── 03 Your visit ─────────────────────────────────────────── */}
      <section className="py-20 md:py-28">
        <Container className="grid gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-36">
              <Kicker index="03">Your visit</Kicker>
              <h2 className="mt-5 text-balance text-[32px] font-editorial font-normal leading-[1.05] tracking-[-0.015em] text-[#0B1F3A] sm:text-[42px]">
                What to expect, from booking to your report
              </h2>
              <div className="relative mt-10 aspect-[4/5] overflow-hidden bg-slate-100">
                <Image
                  src={SITE_PHOTOS.waiting.src}
                  alt={SITE_PHOTOS.waiting.alt}
                  fill
                  sizes="(min-width: 1024px) 440px, 100vw"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
          <ol className="border-t-2 border-[#0B1F3A] lg:col-span-7">
            {VISIT_STEPS.map((step, index) => (
              <li key={step.title} className="grid grid-cols-[3.5rem_1fr] gap-x-4 border-b border-slate-200 py-8 sm:grid-cols-[5rem_1fr]">
                <span className="font-editorial text-[44px] font-normal leading-none text-primary tabular-nums sm:text-[56px]">
                  {index + 1}
                </span>
                <div>
                  <h3 className="text-[22px] font-editorial font-medium tracking-[-0.01em] text-[#0B1F3A]">{step.title}</h3>
                  <p className="mt-2 max-w-xl text-[16px] leading-relaxed text-slate-600">{step.text}</p>
                </div>
              </li>
            ))}
            <li className="pt-8">
              <PrimaryLink href="/book">
                Book an appointment <ArrowRight className="size-4" aria-hidden />
              </PrimaryLink>
            </li>
          </ol>
        </Container>
      </section>

      {/* ─── 04 Patient information — three newspaper columns ─────── */}
      <section className="border-t border-slate-200 pb-24 pt-20 md:pt-28">
        <Container>
          <SectionHead index="04" kicker="Patient information" title="Before you come in" />
          <div className="mt-12 grid gap-12 md:grid-cols-3 md:gap-10">
            <InfoColumn title="Hours">
              <table className="w-full text-[15px]">
                <tbody className="divide-y divide-slate-200">
                  {[
                    ["Emergency & pharmacy", "24 hours"],
                    ["Outpatient clinics", "Mon–Sat, 9–7"],
                    ["Sample collection", "Mon–Sat, 7:30–8"],
                    ["Ward visiting", "11–1 and 5–7"],
                  ].map(([label, value]) => (
                    <tr key={label}>
                      <th scope="row" className="py-2.5 pr-4 text-left font-normal text-slate-600">{label}</th>
                      <td className="py-2.5 text-right font-medium text-[#0B1F3A]">{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <TextLink href="/contact" className="mt-6">Hours & directions</TextLink>
            </InfoColumn>
            <InfoColumn title="Insurance & cashless">
              <p>
                Our insurance desk handles pre-authorisation with leading insurers and TPAs. Bring your policy card and a photo
                ID to admission, and we will raise the claim for you.
              </p>
              <p>
                Planned procedures receive a written estimate before admission, and every bill is itemised with GST.
              </p>
            </InfoColumn>
            <InfoColumn title="Patient portal">
              <p>
                After your first visit you can sign in to see upcoming appointments, verified lab and imaging reports, and your
                bills — on any phone or computer.
              </p>
              <TextLink href="/login" className="mt-2">Sign in to the portal</TextLink>
            </InfoColumn>
          </div>
        </Container>
      </section>

    </>
  )
}

function LedgerCell({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("py-6 md:px-6", className)}>
      <dt className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</dt>
      <dd className="mt-3 text-[17px] font-semibold tracking-[-0.01em] text-[#0B1F3A]">{children}</dd>
    </div>
  )
}

function InfoColumn({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-slate-300 pt-5">
      <h3 className="text-[21px] font-editorial font-medium tracking-[-0.01em] text-[#0B1F3A]">{title}</h3>
      <div className="mt-4 flex flex-col gap-3 text-[15px] leading-relaxed text-slate-600">{children}</div>
    </div>
  )
}

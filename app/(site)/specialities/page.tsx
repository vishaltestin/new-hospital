import Image from "next/image"
import Link from "next/link"
import { ArrowRight } from "lucide-react"

import { Container, DoctorThumb, PageIntro } from "@/components/site/site-bits"
import { DEPARTMENT_PHOTOS } from "@/lib/public/media"
import { getPublicDepartments, getPublicDoctors } from "@/lib/public/site"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"
export const metadata = { title: "Departments — DigitalFueled Multispeciality Hospital" }

export default async function SpecialitiesPage() {
  const [departments, doctors] = await Promise.all([getPublicDepartments(), getPublicDoctors()])

  return (
    <>
      <PageIntro
        kicker="Specialities"
        title="Departments and diagnostic services"
        lede="Clinical departments run their own outpatient clinics. Diagnostics work on the same record, so results reach your consultant without a courier."
      >
        <nav aria-label="Departments" className="mt-12 columns-2 gap-8 border-t border-[#0B1F3A]/15 pt-5 text-[15px] sm:columns-3 lg:columns-5">
          {departments.map((department, index) => (
            <a
              key={department.id}
              href={`#${department.code.toLowerCase()}`}
              className="flex gap-3 py-1.5 font-medium text-slate-600 hover:text-primary"
            >
              <span className="w-6 tabular-nums text-slate-400">{String(index + 1).padStart(2, "0")}</span>
              {department.name}
            </a>
          ))}
        </nav>
      </PageIntro>

      <Container className="py-8 md:py-12">
        {departments.map((department, index) => {
          const team = doctors.filter((doctor) => doctor.departmentId === department.id)
          const photo = DEPARTMENT_PHOTOS[department.code]
          return (
            <section
              key={department.id}
              id={department.code.toLowerCase()}
              aria-labelledby={`h-${department.code}`}
              className="grid scroll-mt-32 gap-8 border-b border-slate-200 py-14 lg:grid-cols-12 lg:gap-12"
            >
              <div className="lg:col-span-1">
                <span className="text-[13px] font-semibold tabular-nums text-primary">{String(index + 1).padStart(2, "0")}</span>
              </div>
              <div className={cn(photo ? "lg:col-span-6" : "lg:col-span-7")}>
                <h2 id={`h-${department.code}`} className="text-[32px] font-editorial font-normal leading-[1.05] tracking-[-0.015em] text-[#0B1F3A] sm:text-[40px]">
                  {department.name}
                </h2>
                {department.description ? (
                  <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-slate-600">{department.description}</p>
                ) : null}
                <dl className="mt-8 grid max-w-xl grid-cols-2 border-t border-slate-200 text-[14px]">
                  <div className="py-3 pr-4">
                    <dt className="text-slate-500">Where</dt>
                    <dd className="mt-0.5 font-medium text-[#0B1F3A]">{department.location ?? "Main building"}</dd>
                  </div>
                  <div className="py-3">
                    <dt className="text-slate-500">Access</dt>
                    <dd className="mt-0.5 font-medium text-[#0B1F3A]">
                      {team.length
                        ? "Book online or by phone"
                        : department.code === "EMER"
                          ? "Walk in, 24 hours"
                          : "On a consultant's referral"}
                    </dd>
                  </div>
                </dl>

                {team.length ? (
                  <div className="mt-8">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Consultants</p>
                    <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
                      {team.map((doctor) => (
                        <li key={doctor.id}>
                          <Link href={`/our-doctors/${doctor.id}`} className="group flex items-center gap-4 py-3">
                            <DoctorThumb doctor={doctor} className="w-10" />
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold text-[#0B1F3A] group-hover:text-primary">{doctor.name}</span>
                              <span className="block text-[13px] text-slate-500">{doctor.speciality}</span>
                            </span>
                            <span className="hidden text-[13px] text-slate-500 sm:block">{doctor.clinicDays}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <Link
                      href={`/book?speciality=${department.id}`}
                      className="mt-6 inline-flex items-center gap-2 text-[15px] font-semibold text-primary hover:underline"
                    >
                      Book in {department.name} <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  </div>
                ) : (
                  <p className="mt-8 max-w-xl border-l-2 border-primary pl-5 text-[15px] leading-relaxed text-slate-700">
                    {department.code === "EMER"
                      ? "Open every hour of every day. Walk in or call the emergency line — no appointment is needed, and patients are seen in order of clinical urgency."
                      : "This service is arranged by your treating consultant. Ask at reception or during your consultation."}
                  </p>
                )}
              </div>
              {photo ? (
                <div className="lg:col-span-5">
                  <div className="relative aspect-[4/3] overflow-hidden bg-slate-100 lg:aspect-[4/5]">
                    <Image src={photo.src} alt={photo.alt} fill sizes="(min-width: 1024px) 460px, 100vw" className="object-cover" />
                  </div>
                </div>
              ) : null}
            </section>
          )
        })}
      </Container>
    </>
  )
}

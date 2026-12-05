import Link from "next/link"

import { Container, DoctorEntry, PageIntro } from "@/components/site/site-bits"
import { getPublicDepartments, getPublicDoctors } from "@/lib/public/site"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"
export const metadata = { title: "Our consultants — DigitalFueled Multispeciality Hospital" }

export default async function DoctorsPage({ searchParams }: { searchParams: Promise<{ speciality?: string }> }) {
  const { speciality } = await searchParams
  const [doctors, departments] = await Promise.all([getPublicDoctors(), getPublicDepartments()])
  const withDoctors = departments.filter((d) => d.doctorCount > 0)
  const active = withDoctors.find((d) => d.id === speciality) ?? null
  const shown = active ? doctors.filter((d) => d.departmentId === active.id) : doctors

  return (
    <>
      <PageIntro
        kicker="Find a doctor"
        title="Our consultants"
        lede="Every consultant publishes their clinic days and consultation fee. Open a profile for weekly timings, or book a slot directly."
      >
        <nav aria-label="Filter by speciality" className="mt-12 flex gap-x-8 gap-y-3 overflow-x-auto border-t border-[#0B1F3A]/15 pt-5 text-[15px]">
          <FilterLink href="/our-doctors" active={!active} label="All" count={doctors.length} />
          {withDoctors.map((department) => (
            <FilterLink
              key={department.id}
              href={`/our-doctors?speciality=${department.id}`}
              active={active?.id === department.id}
              label={department.name}
              count={department.doctorCount}
            />
          ))}
        </nav>
      </PageIntro>

      <Container className="py-16 md:py-20">
        {shown.length ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-3 border-t-2 border-[#0B1F3A] pt-5">
              <h2 className="font-editorial text-[28px] font-normal tracking-[-0.015em] text-[#0B1F3A]">
                {active ? active.name : "All consultants"}
              </h2>
              <p className="text-[14px] text-slate-500">
                {active?.location ? `${active.location} · ` : ""}
                {shown.length} consultant{shown.length > 1 ? "s" : ""}
              </p>
            </div>
            <div className="mt-10 grid gap-x-8 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((doctor, index) => (
                <DoctorEntry key={doctor.id} doctor={doctor} priority={index < 3} />
              ))}
            </div>
          </>
        ) : (
          <p className="border-y border-slate-200 py-12 text-center text-slate-600">
            No consultants are listed for this speciality yet.{" "}
            <Link href="/our-doctors" className="font-semibold text-primary">See all consultants</Link>
          </p>
        )}
      </Container>
    </>
  )
}

function FilterLink({ href, active, label, count }: { href: string; active: boolean; label: string; count: number }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "shrink-0 whitespace-nowrap border-b-2 pb-2 font-medium transition-colors",
        active ? "border-primary text-[#0B1F3A]" : "border-transparent text-slate-500 hover:text-[#0B1F3A]"
      )}
    >
      {label} <span className="tabular-nums text-slate-400">{count}</span>
    </Link>
  )
}

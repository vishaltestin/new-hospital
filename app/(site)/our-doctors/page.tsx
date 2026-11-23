import { DoctorCard, PageIntro } from "@/components/site/site-bits"
import { getPublicDepartments, getPublicDoctors } from "@/lib/public/site"
import Link from "next/link"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"
export const metadata = { title: "Our doctors — DigitalFueled Multispeciality Hospital" }

export default async function DoctorsPage({ searchParams }: { searchParams: Promise<{ speciality?: string }> }) {
  const { speciality } = await searchParams
  const [doctors, departments] = await Promise.all([getPublicDoctors(), getPublicDepartments()])
  const withDoctors = departments.filter((d) => d.doctorCount > 0)
  const shown = speciality ? doctors.filter((d) => d.departmentId === speciality) : doctors

  return (
    <>
      <PageIntro
        eyebrow="Find a doctor"
        title="Consultants at DigitalFueled"
        description="Clinic days and consultation fees are published for every doctor. Choose one to see their profile or book straight away."
      >
        <nav aria-label="Filter by speciality" className="mt-8 flex flex-wrap gap-2">
          <Link
            href="/our-doctors"
            className={cn(
              "rounded-full border bg-white px-4 py-1.5 text-sm font-medium text-slate-700 hover:border-primary/50",
              !speciality && "border-primary bg-primary text-white hover:border-primary"
            )}
          >
            All ({doctors.length})
          </Link>
          {withDoctors.map((department) => (
            <Link
              key={department.id}
              href={`/our-doctors?speciality=${department.id}`}
              className={cn(
                "rounded-full border bg-white px-4 py-1.5 text-sm font-medium text-slate-700 hover:border-primary/50",
                speciality === department.id && "border-primary bg-primary text-white hover:border-primary"
              )}
            >
              {department.name} ({department.doctorCount})
            </Link>
          ))}
        </nav>
      </PageIntro>
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 md:py-16">
        {shown.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((doctor) => (
              <DoctorCard key={doctor.id} doctor={doctor} />
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed p-10 text-center text-slate-600">
            No consultants are listed for this speciality yet. <Link href="/our-doctors" className="font-medium text-primary">See all doctors</Link>
          </p>
        )}
      </div>
    </>
  )
}

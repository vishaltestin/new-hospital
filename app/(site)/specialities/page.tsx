import Link from "next/link"
import { MapPin } from "lucide-react"

import { Button } from "@/components/ui/button"
import { DoctorAvatar, PageIntro, SpecialityIcon } from "@/components/site/site-bits"
import { getPublicDepartments, getPublicDoctors } from "@/lib/public/site"

export const dynamic = "force-dynamic"
export const metadata = { title: "Specialities — DigitalFueled Multispeciality Hospital" }

export default async function SpecialitiesPage() {
  const [departments, doctors] = await Promise.all([getPublicDepartments(), getPublicDoctors()])

  return (
    <>
      <PageIntro
        eyebrow="Specialities"
        title="Clinical departments and diagnostic services"
        description="Each department runs its own outpatient clinics and works on the same patient record as our labs, imaging and pharmacy."
      />
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-12 sm:px-6 md:py-16">
        {departments.map((department) => {
          const team = doctors.filter((doctor) => doctor.departmentId === department.id)
          return (
            <section
              key={department.id}
              id={department.code.toLowerCase()}
              className="scroll-mt-28 grid grid-cols-1 gap-6 rounded-xl border bg-white p-6 md:grid-cols-[1.4fr_1fr] md:p-8"
            >
              <div className="flex gap-5">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-primary">
                  <SpecialityIcon code={department.code} className="size-6" />
                </span>
                <div>
                  <h2 className="text-xl font-semibold text-slate-900">{department.name}</h2>
                  {department.description ? (
                    <p className="mt-2 max-w-2xl leading-relaxed text-slate-600">{department.description}</p>
                  ) : null}
                  {department.location ? (
                    <p className="mt-3 flex items-center gap-1.5 text-sm text-slate-500">
                      <MapPin className="size-4" aria-hidden />
                      {department.location}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="flex flex-col justify-center gap-3 rounded-lg bg-slate-50 p-4">
                {team.length ? (
                  <>
                    <ul className="space-y-3">
                      {team.map((doctor) => (
                        <li key={doctor.id} className="flex items-center gap-3">
                          <DoctorAvatar name={doctor.name} initials={doctor.initials} className="size-9 text-xs ring-2" />
                          <span className="min-w-0 flex-1">
                            <Link href={`/our-doctors/${doctor.id}`} className="block truncate text-sm font-medium hover:text-primary">
                              {doctor.name}
                            </Link>
                            <span className="block truncate text-xs text-slate-500">{doctor.clinicDays}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <Button asChild className="w-full sm:w-auto sm:self-start">
                      <Link href={`/book?speciality=${department.id}`}>Book in {department.name}</Link>
                    </Button>
                  </>
                ) : (
                  <p className="text-sm text-slate-600">
                    {department.code === "EMER"
                      ? "Open 24 hours, every day. Walk in or call the emergency line — no appointment needed."
                      : "Services are arranged by your treating consultant. Ask at reception or in your consultation."}
                  </p>
                )}
              </div>
            </section>
          )
        })}
      </div>
    </>
  )
}

import Link from "next/link"
import { notFound } from "next/navigation"
import { CalendarDays, ChevronLeft, GraduationCap, IndianRupee } from "lucide-react"

import { Button } from "@/components/ui/button"
import { DoctorAvatar, DoctorCard, formatRupees } from "@/components/site/site-bits"
import { getPublicDoctor, getPublicDoctors } from "@/lib/public/site"

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const doctor = await getPublicDoctor((await params).id)
  return { title: doctor ? `${doctor.name} — ${doctor.speciality ?? "Consultant"}` : "Doctor not found" }
}

export default async function DoctorProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const doctor = await getPublicDoctor(id)
  if (!doctor) notFound()
  const colleagues = (await getPublicDoctors()).filter((d) => d.id !== doctor.id && d.departmentId === doctor.departmentId).slice(0, 3)

  return (
    <div className="bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 md:py-12">
        <Link href="/our-doctors" className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-primary">
          <ChevronLeft className="size-4" aria-hidden /> All doctors
        </Link>
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
          <article className="rounded-xl border bg-white p-6 md:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <DoctorAvatar name={doctor.name} initials={doctor.initials} className="size-20 text-2xl" />
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{doctor.name}</h1>
                <p className="mt-1 text-primary">{doctor.speciality}</p>
                <p className="text-sm text-slate-500">{doctor.departmentName}</p>
              </div>
            </div>
            {doctor.bio ? <p className="mt-6 max-w-2xl text-[15px] leading-relaxed text-slate-700">{doctor.bio}</p> : null}
            <dl className="mt-6 grid gap-4 border-t pt-6 sm:grid-cols-2">
              {doctor.qualifications ? (
                <div className="flex gap-3">
                  <GraduationCap className="mt-0.5 size-5 text-slate-400" aria-hidden />
                  <div>
                    <dt className="text-sm text-slate-500">Qualifications</dt>
                    <dd className="font-medium text-slate-800">{doctor.qualifications}</dd>
                  </div>
                </div>
              ) : null}
              <div className="flex gap-3">
                <IndianRupee className="mt-0.5 size-5 text-slate-400" aria-hidden />
                <div>
                  <dt className="text-sm text-slate-500">Consultation fee</dt>
                  <dd className="font-medium text-slate-800">{formatRupees(doctor.consultationFee)} · pay at reception</dd>
                </div>
              </div>
            </dl>
          </article>

          <aside className="h-fit rounded-xl border bg-white p-6 lg:sticky lg:top-28">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <CalendarDays className="size-5 text-primary" aria-hidden /> Clinic timings
            </h2>
            {doctor.sessions.length ? (
              <table className="mt-4 w-full text-sm">
                <tbody className="divide-y">
                  {doctor.sessions.map((session, index) => (
                    <tr key={`${session.day}-${index}`}>
                      <th scope="row" className="py-2 pr-3 text-left font-medium text-slate-700">{session.day}</th>
                      <td className="py-2 text-right tabular-nums text-slate-600">
                        {session.from} – {session.to}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="mt-3 text-sm text-slate-600">By appointment — call the front desk.</p>
            )}
            {doctor.isAccepting ? (
              <Button asChild className="mt-5 w-full" size="lg">
                <Link href={`/book?doctor=${doctor.id}`}>Book with {doctor.name.replace(/^Dr\.?\s*/, "Dr. ")}</Link>
              </Button>
            ) : (
              <p className="mt-5 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
                Not taking new online bookings at the moment.
              </p>
            )}
          </aside>
        </div>

        {colleagues.length ? (
          <section className="mt-12">
            <h2 className="text-lg font-semibold text-slate-900">Also in {doctor.departmentName}</h2>
            <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {colleagues.map((colleague) => (
                <DoctorCard key={colleague.id} doctor={colleague} />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  )
}

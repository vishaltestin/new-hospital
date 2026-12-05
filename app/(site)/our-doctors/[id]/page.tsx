import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ArrowRight } from "lucide-react"

import { Container, DoctorEntry, DoctorPortrait, Kicker, PrimaryLink, formatRupees } from "@/components/site/site-bits"
import { getPublicDepartments, getPublicDoctor, getPublicDoctors } from "@/lib/public/site"

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const doctor = await getPublicDoctor((await params).id)
  return { title: doctor ? `${doctor.name} — ${doctor.speciality ?? "Consultant"}` : "Doctor not found" }
}

export default async function DoctorProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const doctor = await getPublicDoctor(id)
  if (!doctor) notFound()
  const [all, departments] = await Promise.all([getPublicDoctors(), getPublicDepartments()])
  const colleagues = all.filter((d) => d.id !== doctor.id && d.departmentId === doctor.departmentId).slice(0, 3)
  const department = departments.find((d) => d.id === doctor.departmentId)

  return (
    <>
      <section className="border-b border-slate-200 bg-[#F5F4EF]">
        <Container className="pb-14 pt-8 md:pb-20">
          <Link href="/our-doctors" className="inline-flex items-center gap-2 text-[14px] font-medium text-slate-500 hover:text-[#0B1F3A]">
            <ArrowLeft className="size-4" aria-hidden /> All consultants
          </Link>
          <div className="mt-10 grid gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-4">
              <DoctorPortrait doctor={doctor} priority sizes="(min-width: 1024px) 400px, 100vw" />
            </div>
            <div className="flex flex-col lg:col-span-8">
              <Kicker>{doctor.departmentName ?? "Consultant"}</Kicker>
              <h1 className="mt-6 text-[40px] font-editorial font-normal leading-[1] tracking-[-0.015em] text-[#0B1F3A] sm:text-[60px]">
                {doctor.name}
              </h1>
              <p className="mt-4 text-[20px] text-slate-600">{doctor.speciality}</p>
              {doctor.qualifications ? <p className="mt-1 text-[15px] text-slate-500">{doctor.qualifications}</p> : null}
              {doctor.bio ? (
                <p className="mt-8 max-w-2xl border-l-2 border-primary pl-6 font-editorial text-[21px] leading-relaxed text-[#0B1F3A]">
                  {doctor.bio}
                </p>
              ) : null}

              <div className="mt-auto grid gap-10 pt-12 md:grid-cols-2">
                <div>
                  <h2 className="border-t-2 border-[#0B1F3A] pt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Weekly clinic
                  </h2>
                  {doctor.sessions.length ? (
                    <table className="mt-2 w-full text-[15px]">
                      <tbody className="divide-y divide-slate-200">
                        {doctor.sessions.map((session, index) => (
                          <tr key={`${session.day}-${index}`}>
                            <th scope="row" className="py-2.5 pr-3 text-left font-medium text-[#0B1F3A]">{session.day}</th>
                            <td className="py-2.5 text-right tabular-nums text-slate-600">
                              {session.from} – {session.to}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="mt-4 text-[15px] text-slate-600">By appointment — please call the front desk.</p>
                  )}
                </div>
                <div>
                  <h2 className="border-t-2 border-[#0B1F3A] pt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Consultation
                  </h2>
                  <p className="mt-4 text-[40px] font-semibold tabular-nums tracking-[-0.03em] text-[#0B1F3A]">
                    {formatRupees(doctor.consultationFee)}
                  </p>
                  <p className="text-[14px] text-slate-500">Paid at reception on arrival. Tests are billed separately.</p>
                  {department?.location ? (
                    <p className="mt-4 text-[14px] text-slate-600">Clinic: {department.location}</p>
                  ) : null}
                  <div className="mt-6">
                    {doctor.isAccepting ? (
                      <PrimaryLink href={`/book?doctor=${doctor.id}`}>
                        Book with {doctor.name} <ArrowRight className="size-4" aria-hidden />
                      </PrimaryLink>
                    ) : (
                      <p className="border-l-2 border-amber-500 pl-4 text-[15px] text-slate-700">
                        Not taking new online bookings at the moment. Please call the front desk.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Container>
      </section>

      {colleagues.length ? (
        <Container className="py-16 md:py-20">
          <h2 className="border-t-2 border-[#0B1F3A] pt-5 text-[28px] font-editorial font-normal tracking-[-0.015em] text-[#0B1F3A]">
            Also in {doctor.departmentName}
          </h2>
          <div className="mt-10 grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
            {colleagues.map((colleague) => (
              <DoctorEntry key={colleague.id} doctor={colleague} />
            ))}
          </div>
        </Container>
      ) : null}
    </>
  )
}

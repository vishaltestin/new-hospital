import { BookingWizard } from "@/components/site/booking-wizard"
import { Container, Kicker } from "@/components/site/site-bits"
import { bookingWindow, getPublicDepartments, getPublicDoctors, getSiteInfo } from "@/lib/public/site"

export const dynamic = "force-dynamic"
export const metadata = {
  title: "Book an appointment — DigitalFueled Multispeciality Hospital",
  description: "Choose a consultant, pick a live slot and get your appointment number instantly.",
}

export default async function BookPage({
  searchParams,
}: {
  searchParams: Promise<{ doctor?: string; speciality?: string; date?: string }>
}) {
  const params = await searchParams
  const [site, doctors, departments] = await Promise.all([getSiteInfo(), getPublicDoctors(), getPublicDepartments()])
  const days = bookingWindow(site?.timezone ?? "Asia/Kolkata", 14)
  const bookable = doctors.filter((doctor) => doctor.isAccepting)
  const initialDoctor = bookable.find((doctor) => doctor.id === params.doctor)?.id ?? null
  const initialDate = days.some((day) => day.dateISO === params.date) ? params.date! : null

  return (
    <>
      <section className="border-b border-slate-200 bg-[#F5F4EF]">
        <Container className="grid gap-6 pb-10 pt-10 md:grid-cols-12 md:items-end md:pb-12 md:pt-14">
          <div className="md:col-span-8">
            <Kicker>Appointments</Kicker>
            <h1 className="mt-5 font-editorial text-[40px] font-normal leading-[1.02] tracking-[-0.02em] text-[#0B1F3A] sm:text-[56px]">
              Book an appointment
            </h1>
          </div>
          <p className="text-[16px] leading-relaxed text-slate-600 md:col-span-4">
            These are live clinic times. Your slot is reserved the moment you confirm. There is nothing to pay online.
          </p>
        </Container>
      </section>
      <Container className="min-h-[60vh] pb-24 pt-10">
        <BookingWizard
          doctors={bookable}
          departments={departments.filter((d) => d.doctorCount > 0).map((d) => ({ id: d.id, name: d.name, code: d.code }))}
          days={days}
          initialDoctorId={initialDoctor}
          initialSpeciality={params.speciality ?? null}
          initialDate={initialDate}
          phone={site?.phone ?? null}
          patientIdLabel={site?.patientIdLabel ?? "UHID"}
        />
      </Container>
    </>
  )
}

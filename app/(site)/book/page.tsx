import { BookingWizard } from "@/components/site/booking-wizard"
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
    <div className="min-h-[70vh] bg-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 md:py-12">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Book an appointment</h1>
        <p className="mt-1.5 text-slate-600">Live availability — your slot is reserved the moment you confirm.</p>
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
      </div>
    </div>
  )
}

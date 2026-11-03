import type { Metadata } from "next"

import { PageHeader } from "@/components/page-header"
import { BookingForm } from "@/components/appointments/booking-form"
import { requirePermission } from "@/lib/rbac/guard"
import { listBookableDoctors } from "@/lib/scheduling/availability"
import { todayISO } from "@/lib/time/zone"

export const metadata: Metadata = { title: "Book appointment" }
export const dynamic = "force-dynamic"

export default async function NewAppointmentPage({
  searchParams,
}: {
  searchParams: Promise<{ doctor?: string }>
}) {
  const context = await requirePermission("appointment:create", {
    nextPath: "/appointments/new",
  })

  const { doctor } = await searchParams
  const doctors = await listBookableDoctors(context)

  return (
    <div className="space-y-4">
      <PageHeader
        title="Book an appointment"
        description="Search for the patient, pick a doctor and choose a slot. Availability comes from the doctor's weekly clinic template minus leave and existing bookings."
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Appointments", href: "/appointments" },
          { label: "Book" },
        ]}
      />

      <BookingForm
        doctors={doctors.map((entry) => ({
          id: entry.id,
          name: entry.user.name,
          speciality: entry.speciality,
          departmentName: entry.department?.name ?? null,
          consultationFee: entry.consultationFee.toString(),
          isAcceptingAppointments: entry.isAcceptingAppointments,
          scheduleDays: entry.schedules.map((schedule) => schedule.dayOfWeek),
        }))}
        todayISO={todayISO(context.organization?.timezone)}
        currency={context.organization?.currency ?? "INR"}
        locale={context.organization?.locale ?? "en-IN"}
        defaultDoctorId={doctor}
      />
    </div>
  )
}

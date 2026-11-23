import type { Metadata } from "next"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { NoPortalRecord, StatusPill } from "@/components/portal/portal-parts"
import { requirePermission } from "@/lib/rbac/guard"
import { getPortalAppointments, getPortalPatient } from "@/lib/queries/portal"
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format"
import { DataGrid } from "@/components/data-grid"
import { PortalBookDialog, PortalCancelButton } from "@/components/portal/portal-booking"
import { bookingWindow, getPublicDoctors, getSiteInfo } from "@/lib/public/site"

export const metadata: Metadata = { title: "My appointments" }
export const dynamic = "force-dynamic"

export default async function PortalAppointmentsPage() {
  const context = await requirePermission("portal:access", {
    nextPath: "/portal/appointments",
  })
  const patient = await getPortalPatient(context)
  if (!patient) return <NoPortalRecord />

  const [upcoming, past, site, doctors] = await Promise.all([
    getPortalAppointments(patient.id, { upcomingOnly: true }),
    getPortalAppointments(patient.id),
    getSiteInfo(),
    getPublicDoctors(),
  ])
  const days = site ? bookingWindow(site.timezone, 14) : []
  const bookable = doctors
    .filter((doctor) => doctor.isAccepting)
    .map((doctor) => ({
      id: doctor.id,
      name: doctor.name,
      speciality: doctor.speciality,
      departmentName: doctor.departmentName,
      consultationFee: doctor.consultationFee,
      weekdays: doctor.weekdays,
      clinicDays: doctor.clinicDays,
    }))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Appointments</h1>
          <p className="text-sm text-muted-foreground">
            Everything booked for {patient.mrn}, newest first.
          </p>
        </div>
        {site && bookable.length ? <PortalBookDialog doctors={bookable} days={days} /> : null}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Coming up</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing booked at the moment.
            </p>
          ) : (
            upcoming.map((appointment) => (
              <div key={appointment.id} className="rounded-md border px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">
                    {formatDateTime(appointment.scheduledStart)}
                  </p>
                  <StatusPill status={appointment.status} />
                </div>
                <p className="text-xs text-muted-foreground">
                  {appointment.doctor}
                  {appointment.speciality ? ` (${appointment.speciality})` : ""}
                  {appointment.department ? ` · ${appointment.department}` : ""}
                  {appointment.room ? ` · room ${appointment.room}` : ""}
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-muted-foreground">
                    {appointment.appointmentNo} · {appointment.type.toLowerCase().replace(/_/g, "-")}{" "}
                    · {formatCurrency(appointment.fee)}
                  </p>
                  {appointment.status === "BOOKED" ? (
                    <PortalCancelButton
                      appointmentId={appointment.id}
                      appointmentNo={appointment.appointmentNo}
                      when={formatDateTime(appointment.scheduledStart)}
                      allowed={appointment.cancellable}
                    />
                  ) : null}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">History</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto px-0">
          {past.length === 0 ? (
            <p className="px-4 text-sm text-muted-foreground">
              No appointments yet.
            </p>
          ) : (
            <DataGrid
              bare
              columns={[
                { id: "when", header: "When" },
                { id: "doctor", header: "Doctor" },
                { id: "department", header: "Department" },
                { id: "status", header: "Status" },
                { id: "fee", header: "Fee", align: "right" },
              ]}
              rows={past.map((appointment) => ({
                id: String(appointment.id),
                className: "border-b last:border-0",
                cells: {
                  when: <>{formatDate(appointment.scheduledStart)}</>,
                  doctor: <>{appointment.doctor}</>,
                  department: <>{appointment.department ?? "—"}</>,
                  status: (
                    <>
                      <StatusPill status={appointment.status} />
                    </>
                  ),
                  fee: <>{formatCurrency(appointment.fee)}</>,
                },
              }))}
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}

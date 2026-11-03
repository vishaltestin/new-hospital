import type { Metadata } from "next"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { NoPortalRecord, StatusPill } from "@/components/portal/portal-parts"
import { requirePermission } from "@/lib/rbac/guard"
import { getPortalAppointments, getPortalPatient } from "@/lib/queries/portal"
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format"

export const metadata: Metadata = { title: "My appointments" }
export const dynamic = "force-dynamic"

export default async function PortalAppointmentsPage() {
  const context = await requirePermission("portal:access", { nextPath: "/portal/appointments" })
  const patient = await getPortalPatient(context)
  if (!patient) return <NoPortalRecord />

  const [upcoming, past] = await Promise.all([
    getPortalAppointments(patient.id, { upcomingOnly: true }),
    getPortalAppointments(patient.id),
  ])

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Appointments</h1>
        <p className="text-sm text-muted-foreground">
          Everything booked for {patient.mrn}, newest first.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Coming up</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing booked at the moment.</p>
          ) : (
            upcoming.map((appointment) => (
              <div key={appointment.id} className="rounded-md border px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{formatDateTime(appointment.scheduledStart)}</p>
                  <StatusPill status={appointment.status} />
                </div>
                <p className="text-xs text-muted-foreground">
                  {appointment.doctor}
                  {appointment.speciality ? ` (${appointment.speciality})` : ""}
                  {appointment.department ? ` · ${appointment.department}` : ""}
                  {appointment.room ? ` · room ${appointment.room}` : ""}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {appointment.appointmentNo} · {appointment.type.toLowerCase()} ·{" "}
                  {formatCurrency(appointment.fee)}
                </p>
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
            <p className="px-4 text-sm text-muted-foreground">No appointments yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 text-left font-medium">When</th>
                  <th className="px-4 py-2 text-left font-medium">Doctor</th>
                  <th className="px-4 py-2 text-left font-medium">Department</th>
                  <th className="px-4 py-2 text-left font-medium">Status</th>
                  <th className="px-4 py-2 text-right font-medium">Fee</th>
                </tr>
              </thead>
              <tbody>
                {past.map((appointment) => (
                  <tr key={appointment.id} className="border-b last:border-0">
                    <td className="whitespace-nowrap px-4 py-2">
                      {formatDate(appointment.scheduledStart)}
                    </td>
                    <td className="px-4 py-2">{appointment.doctor}</td>
                    <td className="px-4 py-2">{appointment.department ?? "—"}</td>
                    <td className="px-4 py-2">
                      <StatusPill status={appointment.status} />
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatCurrency(appointment.fee)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

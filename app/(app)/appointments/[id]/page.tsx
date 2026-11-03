import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import {
  CalendarDays,
  Clock,
  FileText,
  IndianRupee,
  MapPin,
  Phone,
  Repeat,
  Stethoscope,
  UserRound,
} from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { PageHeader } from "@/components/page-header"
import {
  AppointmentStatusBadge,
  TokenStatusBadge,
} from "@/components/clinical/status-badges"
import { AppointmentActions } from "@/components/appointments/appointment-actions"
import { requirePermission } from "@/lib/rbac/guard"
import { getAppointment } from "@/lib/queries/appointments"
import { getEncounterForAppointment } from "@/lib/queries/emr"
import { logPhiView } from "@/lib/audit/phi"
import {
  calculateAge,
  formatCurrency,
  formatDateTime,
  initials,
} from "@/lib/format"
import { APPOINTMENT_TYPE_LABELS } from "@/lib/validation/appointment"
import { isoFromDateUtc } from "@/lib/time/zone"

export const metadata: Metadata = { title: "Appointment" }
export const dynamic = "force-dynamic"

function TimelineRow({ label, value }: { label: string; value: Date | null }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">
        {value ? formatDateTime(value) : "—"}
      </span>
    </div>
  )
}

export default async function AppointmentPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const context = await requirePermission("appointment:read", {
    nextPath: `/appointments/${id}`,
  })

  const [data, encounter] = await Promise.all([
    getAppointment(context, id),
    getEncounterForAppointment(context, id),
  ])
  if (!data) notFound()

  const { appointment, seriesAppointments, history, timezone } = data

  await logPhiView(context, {
    patientId: appointment.patientId,
    entityLabel: `Appointment ${appointment.appointmentNo}`,
    path: `/appointments/${appointment.id}`,
  })

  const startLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: timezone,
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(appointment.scheduledStart)

  return (
    <div className="space-y-4">
      <PageHeader
        title={appointment.appointmentNo}
        description={`${startLabel} · ${APPOINTMENT_TYPE_LABELS[appointment.type]} · ${appointment.doctorProfile.user.name}`}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Appointments", href: "/appointments" },
          { label: appointment.appointmentNo },
        ]}
        actions={
          <AppointmentActions
            id={appointment.id}
            appointmentNo={appointment.appointmentNo}
            status={appointment.status}
            doctorProfileId={appointment.doctorProfileId}
            seriesId={appointment.seriesId}
            tokenId={appointment.opdToken?.id ?? null}
            dateISO={isoFromDateUtc(appointment.scheduledDate)}
            canUpdate={context.can("appointment:update")}
            canCancel={context.can("appointment:cancel")}
            canConsult={context.can("opd:consult")}
            locale={context.organization?.locale ?? "en-IN"}
          />
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <AppointmentStatusBadge status={appointment.status} />
        {appointment.opdToken ? (
          <Badge variant="outline" className="gap-1.5 font-normal">
            OPD token {appointment.opdToken.tokenNo}
            <TokenStatusBadge status={appointment.opdToken.status} />
          </Badge>
        ) : null}
        {appointment.seriesId ? (
          <Badge variant="secondary" className="gap-1 font-normal">
            <Repeat className="size-3" /> Series
          </Badge>
        ) : null}
        {encounter ? (
          <Button asChild size="xs" variant="outline">
            <Link href={`/encounters/${encounter.id}`}>
              <FileText /> Clinical record · {encounter.encounterNo}
            </Link>
          </Button>
        ) : null}
        {appointment.cancellationReason ? (
          <Badge variant="outline" className="font-normal">
            {appointment.cancellationReason}
          </Badge>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Visit details
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CalendarDays className="size-3" /> Date & time
                </p>
                <p className="text-sm">{startLabel}</p>
              </div>
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Clock className="size-3" /> Duration
                </p>
                <p className="text-sm">
                  {Math.round(
                    (appointment.scheduledEnd.getTime() -
                      appointment.scheduledStart.getTime()) /
                      60000
                  )}{" "}
                  minutes
                </p>
              </div>
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Stethoscope className="size-3" /> Doctor
                </p>
                <p className="text-sm">
                  {appointment.doctorProfile.user.name}
                  {appointment.doctorProfile.department
                    ? ` · ${appointment.doctorProfile.department.name}`
                    : ""}
                </p>
              </div>
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="size-3" /> Room
                </p>
                <p className="text-sm">{appointment.room ?? "—"}</p>
              </div>
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <IndianRupee className="size-3" /> Fee
                </p>
                <p className="text-sm">
                  {formatCurrency(appointment.fee.toString(), {
                    currency: context.organization?.currency,
                    locale: context.organization?.locale,
                  })}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Reason</p>
                <p className="text-sm">{appointment.reason ?? "—"}</p>
              </div>
              {appointment.notes ? (
                <div className="space-y-1 sm:col-span-2">
                  <p className="text-xs text-muted-foreground">Notes</p>
                  <p className="text-sm whitespace-pre-wrap">
                    {appointment.notes}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {seriesAppointments.length > 1 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                  <Repeat className="size-3.5" /> Recurring series
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {seriesAppointments.map((session) => (
                  <div
                    key={session.id}
                    className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                  >
                    <Link
                      href={`/appointments/${session.id}`}
                      className="font-mono hover:underline"
                    >
                      {session.appointmentNo}
                    </Link>
                    <span className="text-muted-foreground tabular-nums">
                      {formatDateTime(session.scheduledStart)}
                    </span>
                    <AppointmentStatusBadge status={session.status} />
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {history.length > 0 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">
                  Other visits by this patient
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {history.map((visit) => (
                  <div
                    key={visit.id}
                    className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                  >
                    <Link
                      href={`/appointments/${visit.id}`}
                      className="font-mono hover:underline"
                    >
                      {visit.appointmentNo}
                    </Link>
                    <span className="text-muted-foreground tabular-nums">
                      {formatDateTime(visit.scheduledStart)}
                    </span>
                    <span className="truncate text-muted-foreground">
                      {visit.doctorProfile.user.name}
                    </span>
                    <AppointmentStatusBadge status={visit.status} />
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2.5">
                <Avatar className="size-10">
                  <AvatarFallback className="text-xs">
                    {initials(
                      `${appointment.patient.firstName} ${appointment.patient.lastName}`
                    )}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <Link
                    href={`/patients/${appointment.patient.id}`}
                    className="block truncate text-sm font-medium hover:underline"
                  >
                    {appointment.patient.firstName}{" "}
                    {appointment.patient.lastName}
                  </Link>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {appointment.patient.mrn}
                  </p>
                </div>
              </div>
              <Separator />
              <div className="space-y-1.5 text-xs">
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Age</span>
                  <span>
                    {calculateAge(appointment.patient.dateOfBirth) ?? "—"} yrs
                  </span>
                </p>
                <p className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <Phone className="size-3" /> Phone
                  </span>
                  <span className="tabular-nums">
                    {appointment.patient.phone ?? "—"}
                  </span>
                </p>
              </div>
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link href={`/patients/${appointment.patient.id}`}>
                  <UserRound /> Open patient record
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Status timeline
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              <TimelineRow label="Booked" value={appointment.createdAt} />
              <TimelineRow label="Checked in" value={appointment.checkedInAt} />
              <TimelineRow label="Consultation" value={appointment.startedAt} />
              <TimelineRow label="Completed" value={appointment.completedAt} />
              <TimelineRow label="Cancelled" value={appointment.cancelledAt} />
              <Separator className="my-1.5" />
              <p className="text-[11px] text-muted-foreground">
                Booked by {appointment.createdBy?.name ?? "system"}
                {appointment.cancelledBy
                  ? ` · cancelled by ${appointment.cancelledBy.name}`
                  : ""}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

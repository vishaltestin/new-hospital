import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { CalendarPlus, Mail, Phone, Stethoscope } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { PageHeader } from "@/components/page-header"
import { ScheduleEditor } from "@/components/doctors/schedule-editor"
import { AppointmentStatusBadge } from "@/components/clinical/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { getDoctor } from "@/lib/queries/doctors"
import { listDepartments } from "@/lib/queries/admin"
import { EditDoctorProfileDialog } from "@/components/doctors/edit-doctor-profile-dialog"
import { formatCurrency, formatDateTime, initials } from "@/lib/format"
import { todayISO } from "@/lib/time/zone"

export const metadata: Metadata = { title: "Doctor schedule" }
export const dynamic = "force-dynamic"

export default async function DoctorPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const context = await requirePermission("doctor:read", {
    nextPath: `/doctors/${id}`,
  })

  const [data, departments] = await Promise.all([
    getDoctor(context, id),
    context.can("doctor:manage") ? listDepartments(context) : Promise.resolve([]),
  ])
  if (!data) notFound()

  const { doctor, upcoming } = data
  const timezone = context.organization?.timezone ?? "Asia/Kolkata"

  return (
    <div className="space-y-4">
      <PageHeader
        title={doctor.user.name}
        description={`${doctor.speciality ?? "Consultant"} · ${
          doctor.department?.name ?? "Unassigned"
        } · ${doctor._count.appointments} appointments on record`}
        icon={Stethoscope}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Doctors", href: "/doctors" },
          { label: doctor.user.name },
        ]}
        actions={
          <>
            {context.can("doctor:manage") ? (
              <EditDoctorProfileDialog
                departments={departments
                  .filter((department) => department.isActive)
                  .map((department) => ({ id: department.id, name: department.name }))}
                doctor={{
                  id: doctor.id,
                  name: doctor.user.name,
                  departmentId: doctor.departmentId,
                  registrationNo: doctor.registrationNo,
                  qualifications: doctor.qualifications,
                  speciality: doctor.speciality,
                  consultationFee: Number(doctor.consultationFee),
                  followUpFee: Number(doctor.followUpFee),
                  slotMinutes: doctor.slotMinutes,
                  isAcceptingAppointments: doctor.isAcceptingAppointments,
                  isActive: doctor.isActive,
                }}
              />
            ) : null}
            {context.can("appointment:create") && doctor.isActive ? (
              <Button asChild size="sm">
                <Link href={`/appointments/new?doctor=${doctor.id}`}>
                  <CalendarPlus /> Book appointment
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-4">
        <div className="space-y-4 xl:col-span-3">
          <ScheduleEditor
            doctorProfileId={doctor.id}
            schedules={doctor.schedules.map((schedule) => ({
              id: schedule.id,
              dayOfWeek: schedule.dayOfWeek,
              startMinute: schedule.startMinute,
              endMinute: schedule.endMinute,
              slotMinutes: schedule.slotMinutes,
              maxPatients: schedule.maxPatients,
              room: schedule.room,
            }))}
            exceptions={doctor.exceptions.map((exception) => ({
              id: exception.id,
              date: exception.date,
              type: exception.type,
              isFullDay: exception.isFullDay,
              startMinute: exception.startMinute,
              endMinute: exception.endMinute,
              reason: exception.reason,
            }))}
            canManage={context.can("doctor:manage")}
            todayISO={todayISO(timezone)}
            locale={context.organization?.locale ?? "en-IN"}
          />

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Upcoming appointments
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {upcoming.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nothing booked yet.
                </p>
              ) : (
                upcoming.map((appointment) => (
                  <div
                    key={appointment.id}
                    className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                  >
                    <Link
                      href={`/appointments/${appointment.id}`}
                      className="font-mono hover:underline"
                    >
                      {appointment.appointmentNo}
                    </Link>
                    <span className="text-muted-foreground tabular-nums">
                      {formatDateTime(appointment.scheduledStart)}
                    </span>
                    <Link
                      href={`/patients/${appointment.patient.id}`}
                      className="truncate text-muted-foreground hover:underline"
                    >
                      {appointment.patient.firstName}{" "}
                      {appointment.patient.lastName}
                    </Link>
                    <AppointmentStatusBadge status={appointment.status} />
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3 pt-5">
              <div className="flex items-center gap-3">
                <Avatar className="size-12">
                  <AvatarFallback>{initials(doctor.user.name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {doctor.user.name}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {doctor.qualifications ?? doctor.speciality ?? "Consultant"}
                  </p>
                </div>
              </div>

              <Separator />

              <div className="space-y-1.5 text-xs">
                <p className="flex items-center gap-1.5">
                  <Mail className="size-3 text-muted-foreground" />
                  <span className="truncate">{doctor.user.email}</span>
                </p>
                {doctor.user.phone ? (
                  <p className="flex items-center gap-1.5">
                    <Phone className="size-3 text-muted-foreground" />
                    <span className="tabular-nums">{doctor.user.phone}</span>
                  </p>
                ) : null}
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Facility</span>
                  <span>{doctor.facility.name}</span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Registration</span>
                  <span className="font-mono">
                    {doctor.registrationNo ?? "—"}
                  </span>
                </p>
              </div>

              <Separator />

              <div className="space-y-1.5 text-xs">
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Consultation</span>
                  <span>
                    {formatCurrency(doctor.consultationFee.toString(), {
                      currency: context.organization?.currency,
                      locale: context.organization?.locale,
                    })}
                  </span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Follow-up</span>
                  <span>
                    {formatCurrency(doctor.followUpFee.toString(), {
                      currency: context.organization?.currency,
                      locale: context.organization?.locale,
                    })}
                  </span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Default slot</span>
                  <span className="tabular-nums">{doctor.slotMinutes} min</span>
                </p>
                <p className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Accepting</span>
                  <Badge
                    variant={
                      doctor.isAcceptingAppointments ? "secondary" : "outline"
                    }
                    className="text-[10px] font-normal"
                  >
                    {doctor.isAcceptingAppointments ? "yes" : "no"}
                  </Badge>
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

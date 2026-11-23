import type { Metadata } from "next"
import Link from "next/link"
import { ArrowUpRight, CalendarClock, Stethoscope } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { CreateDoctorProfileDialog } from "@/components/doctors/create-doctor-profile-dialog"
import { requirePermission } from "@/lib/rbac/guard"
import { listDoctors, listUnprofiledDoctors } from "@/lib/queries/doctors"
import { listDepartments } from "@/lib/queries/admin"
import { formatCurrency, initials } from "@/lib/format"
import { formatMinutes, WEEKDAY_LABELS } from "@/lib/time/zone"

export const metadata: Metadata = { title: "Doctors" }
export const dynamic = "force-dynamic"

export default async function DoctorsPage() {
  const context = await requirePermission("doctor:read", {
    nextPath: "/doctors",
  })

  const [doctors, candidates, departments] = await Promise.all([
    listDoctors(context, { includeInactive: context.can("doctor:manage") }),
    context.can("doctor:manage")
      ? listUnprofiledDoctors(context)
      : Promise.resolve([]),
    listDepartments(context),
  ])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Doctors"
        description="Consultants, their clinic templates and today's load. Schedules here drive every booking slot."
        icon={Stethoscope}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Doctors" },
        ]}
        actions={
          context.can("doctor:manage") ? (
            <CreateDoctorProfileDialog
              candidates={candidates}
              departments={departments.map((department) => ({
                id: department.id,
                name: department.name,
              }))}
            />
          ) : null
        }
      />

      {doctors.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No doctor profiles yet. Create one to start scheduling appointments.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {doctors.map((doctor) => {
            const days = [
              ...new Set(
                doctor.schedules.map((schedule) => schedule.dayOfWeek)
              ),
            ]

            return (
              <Card
                key={doctor.id}
                className={doctor.isActive ? "flex flex-col" : "flex flex-col opacity-60"}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-start gap-2.5">
                    <Avatar className="size-10">
                      <AvatarFallback className="text-xs">
                        {initials(doctor.user.name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <CardTitle className="truncate text-sm font-medium">
                        {doctor.user.name}
                      </CardTitle>
                      <p className="truncate text-xs text-muted-foreground">
                        {doctor.speciality ?? "General"} ·{" "}
                        {doctor.department?.name ?? "Unassigned"}
                      </p>
                    </div>
                    {!doctor.isActive ? (
                      <Badge variant="outline" className="text-[10px] font-normal">
                        inactive
                      </Badge>
                    ) : doctor.isAcceptingAppointments ? (
                      <Badge
                        variant="secondary"
                        className="text-[10px] font-normal"
                      >
                        accepting
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="text-[10px] font-normal"
                      >
                        closed
                      </Badge>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="flex flex-1 flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      {formatCurrency(doctor.consultationFee.toString(), {
                        currency: context.organization?.currency,
                        locale: context.organization?.locale,
                      })}
                    </span>
                    <span className="flex items-center gap-1 tabular-nums">
                      <CalendarClock className="size-3" />
                      {doctor.todayCount} today
                    </span>
                    <span className="tabular-nums">
                      {doctor._count.appointments} total
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {days.length === 0 ? (
                      <span className="text-xs text-muted-foreground">
                        No clinic sessions configured
                      </span>
                    ) : (
                      days.map((day) => (
                        <Badge
                          key={day}
                          variant="outline"
                          className="text-[10px] font-normal"
                        >
                          {WEEKDAY_LABELS[day].slice(0, 3)}
                        </Badge>
                      ))
                    )}
                  </div>

                  {doctor.schedules.length > 0 ? (
                    <div className="space-y-0.5 text-[11px] text-muted-foreground">
                      {doctor.schedules.slice(0, 2).map((schedule) => (
                        <p key={schedule.id} className="tabular-nums">
                          {WEEKDAY_LABELS[schedule.dayOfWeek].slice(0, 3)}{" "}
                          {formatMinutes(schedule.startMinute)}–
                          {formatMinutes(schedule.endMinute)}
                          {schedule.room ? ` · ${schedule.room}` : ""}
                        </p>
                      ))}
                      {doctor.schedules.length > 2 ? (
                        <p>+{doctor.schedules.length - 2} more sessions</p>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="mt-auto flex gap-1.5">
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="flex-1"
                    >
                      <Link href={`/doctors/${doctor.id}`}>
                        Schedule <ArrowUpRight />
                      </Link>
                    </Button>
                    {context.can("appointment:create") ? (
                      <Button asChild size="sm" className="flex-1">
                        <Link href={`/appointments/new?doctor=${doctor.id}`}>
                          Book
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

import type { Metadata } from "next"
import Link from "next/link"
import {
  CalendarPlus,
  CalendarDays,
  CheckCircle2,
  Clock,
  Users,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { DataTable, TableFilter } from "@/components/data-table"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { DateNav } from "@/components/appointments/date-nav"
import {
  appointmentColumns,
  type AppointmentRow,
} from "@/components/appointments/appointment-columns"
import { requirePermission } from "@/lib/rbac/guard"
import { getDayStats, listAppointments } from "@/lib/queries/appointments"
import { listBookableDoctors } from "@/lib/scheduling/availability"
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_LABELS,
  appointmentListQuerySchema,
} from "@/lib/validation/appointment"
import { formatCurrency, formatDate } from "@/lib/format"
import { todayISO } from "@/lib/time/zone"

export const metadata: Metadata = { title: "Appointments" }
export const dynamic = "force-dynamic"

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const context = await requirePermission("appointment:read", {
    nextPath: "/appointments",
  })
  const locale = context.organization?.locale ?? "en-IN"
  const currency = context.organization?.currency ?? "INR"
  const today = todayISO(context.organization?.timezone)

  const raw = await searchParams
  const parsed = appointmentListQuerySchema.safeParse({
    date: typeof raw.date === "string" ? raw.date : undefined,
    doctorProfileId:
      typeof raw.doctorProfileId === "string" ? raw.doctorProfileId : undefined,
    status: typeof raw.status === "string" ? raw.status : undefined,
    q: typeof raw.q === "string" ? raw.q : undefined,
    page: raw.page,
    pageSize: raw.pageSize,
  })

  const query = parsed.success
    ? parsed.data
    : { page: 1, pageSize: 15, date: today }

  const [result, stats, doctors] = await Promise.all([
    listAppointments(context, query),
    getDayStats(context, query.date ?? today),
    listBookableDoctors(context),
  ])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Appointments"
        description="Day sheet across every clinic. Check patients in to place them in the OPD queue."
        icon={CalendarDays}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Appointments" },
        ]}
        actions={
          <>
            <DateNav dateISO={result.dateISO} today={today} locale={locale} />
            {context.can("appointment:create") ? (
              <Button asChild size="sm">
                <Link href="/appointments/new">
                  <CalendarPlus /> Book appointment
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Scheduled today"
          value={stats.total}
          hint={`${stats.booked} awaiting arrival`}
          icon={CalendarDays}
        />
        <StatCard
          label="In the building"
          value={stats.checkedIn + stats.inConsultation}
          hint={`${stats.inConsultation} in consultation`}
          icon={Users}
        />
        <StatCard
          label="Completed"
          value={stats.completed}
          hint={`${stats.noShow} no-shows`}
          icon={CheckCircle2}
        />
        <StatCard
          label="Expected collection"
          value={formatCurrency(stats.expectedRevenue, { currency, locale })}
          hint={`${stats.cancelled} cancelled`}
          icon={Clock}
        />
      </div>

      <DataTable<AppointmentRow>
        columns={appointmentColumns}
        data={result.rows as unknown as AppointmentRow[]}
        total={result.total}
        page={result.page}
        pageSize={result.pageSize}
        pageCount={result.pageCount}
        searchPlaceholder="Search by patient, UHID, phone or appointment no…"
        filterSlot={
          <>
            <TableFilter
              param="status"
              label="Status"
              value={query.status ?? ""}
              options={APPOINTMENT_STATUSES.map((status) => ({
                value: status,
                label: APPOINTMENT_STATUS_LABELS[status],
              }))}
            />
            <TableFilter
              param="doctorProfileId"
              label="Doctor"
              value={query.doctorProfileId ?? ""}
              options={doctors.map((doctor) => ({
                value: doctor.id,
                label: doctor.user.name,
              }))}
            />
          </>
        }
        emptyState={
          <>
            <p>No appointments on {formatDate(result.dateISO, { locale })}.</p>
            {context.can("appointment:create") ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/appointments/new">
                  <CalendarPlus /> Book one
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
    </div>
  )
}

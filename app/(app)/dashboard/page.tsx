import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import {
  ArrowRight,
  BedDouble,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  FlaskConical,
  IndianRupee,
  Pill,
  Siren,
  UserPlus,
  Users,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { StatCard } from "@/components/stat-card"
import { FootfallChart, RevenueFlowChart } from "@/components/dashboard/charts"
import { AppointmentStatusBadge } from "@/components/clinical/status-badges"
import { TriageBadge } from "@/components/criticalcare/status-badges"
import { requireSession } from "@/lib/rbac/guard"
import { getPatientStats, getRecentPatients } from "@/lib/queries/patients"
import { getDayStats, listAppointments } from "@/lib/queries/appointments"
import { getIpdStats } from "@/lib/queries/ipd"
import { getBillingStats } from "@/lib/queries/billing"
import { getDiagnosticsStats } from "@/lib/queries/diagnostics"
import { getErBoard } from "@/lib/queries/emergency"
import { getPharmacyStats } from "@/lib/queries/pharmacy"
import {
  getOpdSeries,
  getRevenueSeries,
  getWardOccupancy,
} from "@/lib/queries/analytics"
import {
  getAttentionItems,
  getMyDoctorProfileId,
  getRecentInpatientMovements,
  type AttentionItem,
} from "@/lib/queries/dashboard"
import { visibleSections } from "@/lib/navigation"
import { formatRelative, initials } from "@/lib/format"
import { todayISO } from "@/lib/time/zone"
import { cn } from "@/lib/utils"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Dashboard" }
export const dynamic = "force-dynamic"

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
})
const inrCompact = (value: number) =>
  value >= 10000000
    ? `₹${(value / 10000000).toFixed(2)} Cr`
    : value >= 100000
      ? `₹${(value / 100000).toFixed(2)} L`
      : rupees.format(value)

/** Compact names for the shortcut grid, where the full nav titles don't fit. */
const SHORT_LABELS: Record<string, string> = {
  "Admissions (IPD)": "Admissions",
  "Medical Records": "Records",
  "Operation Theatre": "OT",
  "Blood Bank": "Blood bank",
}

export default async function DashboardPage() {
  const context = await requireSession("/dashboard")

  // A patient login has no business on the staff dashboard (and no permission to
  // read its data) — send them to their own portal instead of a 403 page.
  if (!context.can("dashboard:view") && context.can("portal:access")) {
    redirect("/portal")
  }

  const can = context.can
  const timezone = context.organization?.timezone ?? "Asia/Kolkata"
  const today = todayISO(timezone)

  const canAppointments = can("appointment:read")
  const canIpd = can("ipd:read")
  const canBilling = can("billing:read")
  const canFinance = canBilling || can("dashboard:financial")
  const canLab = can("lab:read")
  const canEr = can("emergency:read")
  const canPharmacy = can("pharmacy:read")
  const canPatients = can("patient:read")

  const myDoctorProfileId =
    canAppointments && can("emr:sign")
      ? await getMyDoctorProfileId(context)
      : null

  const [
    dayStats,
    clinic,
    ipdStats,
    wards,
    billing,
    revenue,
    footfall,
    diagnostics,
    er,
    pharmacy,
    patientStats,
    recentPatients,
    movements,
    attention,
  ] = await Promise.all([
    canAppointments ? getDayStats(context, today) : null,
    canAppointments
      ? listAppointments(context, {
          date: today,
          page: 1,
          pageSize: 100,
          ...(myDoctorProfileId ? { doctorProfileId: myDoctorProfileId } : {}),
        })
      : null,
    canIpd ? getIpdStats(context) : null,
    canIpd ? getWardOccupancy(context) : null,
    canBilling ? getBillingStats(context) : null,
    canFinance ? getRevenueSeries(context, 6) : null,
    !canFinance && canAppointments ? getOpdSeries(context, 6) : null,
    canLab ? getDiagnosticsStats(context) : null,
    canEr ? getErBoard(context) : null,
    canPharmacy ? getPharmacyStats(context) : null,
    canPatients ? getPatientStats(context) : null,
    canPatients ? getRecentPatients(context, 5) : null,
    canIpd ? getRecentInpatientMovements(context) : null,
    getAttentionItems(context),
  ])

  const hour = Number(
    new Intl.DateTimeFormat("en-IN", {
      hour: "numeric",
      hour12: false,
      timeZone: timezone,
    }).format(new Date())
  )
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"
  const longDate = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: timezone,
  }).format(new Date())

  const firstName = context.name.replace(/^Dr\.?\s+/i, "").split(" ")[0]
  const isDoctorView = Boolean(myDoctorProfileId)
  const clinicRows = clinic?.rows ?? []

  // ── KPI strip ────────────────────────────────────────────────────────────
  const kpis: React.ReactNode[] = []
  if (dayStats) {
    const remaining =
      dayStats.booked + dayStats.checkedIn + dayStats.inConsultation
    kpis.push(
      <StatCard
        key="opd"
        label={isDoctorView ? "My clinic today" : "OPD appointments today"}
        value={isDoctorView ? clinicRows.length : dayStats.total}
        hint={
          isDoctorView
            ? `${clinicRows.filter((row) => row.status === "COMPLETED").length} seen · ${
                clinicRows.filter((row) =>
                  ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"].includes(
                    row.status
                  )
                ).length
              } to go`
            : `${dayStats.completed} seen · ${remaining} to go · ${dayStats.noShow} no-show`
        }
        icon={CalendarCheck2}
        tone="brand"
        href="/appointments"
      />
    )
  }
  if (ipdStats) {
    kpis.push(
      <StatCard
        key="ipd"
        label="Bed occupancy"
        value={`${ipdStats.occupancyRate}%`}
        hint={`${ipdStats.occupied} of ${ipdStats.usable} beds · ${ipdStats.currentInpatients} inpatients`}
        icon={BedDouble}
        tone={ipdStats.occupancyRate >= 85 ? "warning" : "info"}
        href="/ipd"
      />
    )
  }
  if (er) {
    kpis.push(
      <StatCard
        key="er"
        label="Emergency — live"
        value={er.counts.total}
        hint={`${er.counts.critical} critical · ${er.counts.untriaged} untriaged · ${er.counts.breached} past target`}
        icon={Siren}
        tone={
          er.counts.critical > 0 || er.counts.breached > 0
            ? "danger"
            : "neutral"
        }
        href="/emergency"
      />
    )
  }
  if (billing) {
    kpis.push(
      <StatCard
        key="collected"
        label="Collected today"
        value={inrCompact(billing.collectedToday)}
        hint={`${inrCompact(billing.outstanding)} outstanding across ${billing.openInvoices} invoices`}
        icon={IndianRupee}
        tone="success"
        href="/billing"
      />
    )
  }
  if (diagnostics) {
    kpis.push(
      <StatCard
        key="lab"
        label="Diagnostics in progress"
        value={
          diagnostics.awaitingSample +
          diagnostics.awaitingResult +
          diagnostics.imagingPending
        }
        hint={`${diagnostics.awaitingVerification} to verify · ${diagnostics.openAlerts} critical open`}
        icon={FlaskConical}
        tone={diagnostics.openAlerts > 0 ? "danger" : "neutral"}
        href="/lab"
      />
    )
  }
  if (pharmacy) {
    kpis.push(
      <StatCard
        key="rx"
        label="Prescriptions to dispense"
        value={pharmacy.pending}
        hint={`${pharmacy.dispensedToday} dispensed today · ${pharmacy.expiringSoon} batches expiring`}
        icon={Pill}
        tone={pharmacy.pending > 0 ? "warning" : "neutral"}
        href="/pharmacy"
      />
    )
  }
  if (patientStats && kpis.length < 6) {
    kpis.push(
      <StatCard
        key="patients"
        label="Registered patients"
        value={patientStats.total}
        hint={`${patientStats.registeredThisMonth} new this month`}
        icon={Users}
        tone="neutral"
        href="/patients"
      />
    )
  }

  // Per-doctor clinic load from today's list.
  const doctorLoad = new Map<
    string,
    {
      name: string
      speciality: string | null
      total: number
      seen: number
      waiting: number
      active: number
    }
  >()
  for (const row of clinicRows) {
    const key = row.doctorProfile.id
    const entry = doctorLoad.get(key) ?? {
      name: row.doctorProfile.user.name,
      speciality: row.doctorProfile.speciality,
      total: 0,
      seen: 0,
      waiting: 0,
      active: 0,
    }
    if (row.status !== "CANCELLED") entry.total += 1
    if (row.status === "COMPLETED") entry.seen += 1
    if (row.status === "CHECKED_IN") entry.waiting += 1
    if (row.status === "IN_CONSULTATION") entry.active += 1
    doctorLoad.set(key, entry)
  }

  const shortcuts = visibleSections(
    (permission) => !permission || can(permission)
  )
    .flatMap((section) => section.items)
    .filter((item) => item.href !== "/dashboard")
    .slice(0, 8)

  return (
    <div className="space-y-6">
      {/* ── Greeting ─────────────────────────────────────────────────────── */}
      <section className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium tracking-wide text-muted-foreground">
            {longDate}
            <span className="mx-1.5 opacity-40">•</span>
            {context.facilityName ??
              context.organizationName ??
              "Hospital-wide"}
          </p>
          <h1 className="text-[1.6rem] leading-tight font-semibold tracking-[-0.02em]">
            {greeting}, {isDoctorView ? `Dr. ${firstName}` : firstName}
          </h1>
          <p className="text-sm text-muted-foreground">
            {attention.length > 0
              ? `${attention.reduce((sum, item) => sum + item.count, 0)} items across ${attention.length} queues need attention today.`
              : "Everything in your queues is up to date."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("appointment:create") ? (
            <Button asChild variant="outline">
              <Link href="/appointments/new">
                <CalendarPlus /> Book appointment
              </Link>
            </Button>
          ) : null}
          {can("patient:create") ? (
            <Button asChild>
              <Link href="/patients/new">
                <UserPlus /> Register patient
              </Link>
            </Button>
          ) : null}
        </div>
      </section>

      {/* ── KPI strip ────────────────────────────────────────────────────── */}
      {kpis.length > 0 ? (
        <div
          className={cn(
            "grid gap-3 sm:grid-cols-2",
            kpis.length >= 6
              ? "lg:grid-cols-3 2xl:grid-cols-6"
              : kpis.length === 5
                ? "lg:grid-cols-3 2xl:grid-cols-5"
                : kpis.length === 4
                  ? "xl:grid-cols-4"
                  : "lg:grid-cols-3"
          )}
        >
          {kpis}
        </div>
      ) : null}

      {/* ── Trend + attention ────────────────────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-3">
        {revenue || footfall ? (
          <Panel
            className="lg:col-span-2"
            title={revenue ? "Revenue cycle" : "OPD footfall"}
            description={
              revenue
                ? "Charges billed against payments collected · last six months"
                : "Appointments booked per month · last six months"
            }
            action={
              <Link
                href={
                  can("analytics:view")
                    ? "/analytics"
                    : revenue
                      ? "/billing"
                      : "/appointments"
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                {can("analytics:view") ? "Open analytics" : "Open module"}
                <ArrowRight className="size-3" />
              </Link>
            }
          >
            {revenue ? (
              <>
                <div className="mb-2 flex flex-wrap items-end gap-x-8 gap-y-2 px-1">
                  <Figure
                    label="Billed (6 mo)"
                    value={inrCompact(
                      revenue.reduce((sum, row) => sum + row.billed, 0)
                    )}
                    swatch="var(--chart-2)"
                    dashed
                  />
                  <Figure
                    label="Collected (6 mo)"
                    value={inrCompact(
                      revenue.reduce((sum, row) => sum + row.collected, 0)
                    )}
                    swatch="var(--chart-1)"
                  />
                  {billing ? (
                    <Figure
                      label="Unbilled charges"
                      value={inrCompact(billing.unbilledAmount)}
                      hint={`${billing.unbilledCount} items`}
                    />
                  ) : null}
                </div>
                <RevenueFlowChart data={revenue} />
              </>
            ) : footfall ? (
              <FootfallChart
                data={footfall.map((row) => ({
                  label: row.label,
                  visits: row.booked,
                }))}
              />
            ) : null}
          </Panel>
        ) : null}

        <Panel
          className={cn(!(revenue || footfall) && "lg:col-span-3")}
          title="Needs attention"
          description="Live queues waiting on your team"
          contentClassName="p-2"
        >
          <AttentionList items={attention} />
        </Panel>
      </div>

      {/* ── Clinic + beds ────────────────────────────────────────────────── */}
      {clinic || wards ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {clinic ? (
            <Panel
              className={cn(wards ? "lg:col-span-2" : "lg:col-span-3")}
              title={isDoctorView ? "My clinic today" : "Today's clinic"}
              description={`${clinicRows.length} appointments · sorted by time`}
              contentClassName="p-0"
              action={
                <Link
                  href={isDoctorView ? "/opd" : "/appointments"}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  {isDoctorView ? "Open my queue" : "Day sheet"}
                  <ArrowRight className="size-3" />
                </Link>
              }
            >
              <ClinicTable
                rows={clinicRows.slice(0, 8)}
                timezone={timezone}
                showDoctor={!isDoctorView}
              />
              {clinicRows.length > 8 ? (
                <div className="border-t px-4 py-2.5 text-xs text-muted-foreground">
                  +{clinicRows.length - 8} more —{" "}
                  <Link
                    href="/appointments"
                    className="font-medium text-primary hover:underline"
                  >
                    view full day sheet
                  </Link>
                </div>
              ) : null}
            </Panel>
          ) : null}

          {wards && ipdStats ? (
            <Panel
              title="Bed census"
              description={`${ipdStats.available} beds free · ${ipdStats.cleaning} in turnover`}
              action={
                <Link
                  href="/ipd"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  Bed board <ArrowRight className="size-3" />
                </Link>
              }
            >
              <div className="mb-4 flex items-center gap-4">
                <OccupancyRing value={ipdStats.occupancyRate} />
                <div className="grid flex-1 grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <Legend
                    label="Occupied"
                    value={ipdStats.occupied}
                    className="bg-primary"
                  />
                  <Legend
                    label="Available"
                    value={ipdStats.available}
                    className="bg-emerald-500"
                  />
                  <Legend
                    label="Cleaning"
                    value={ipdStats.cleaning}
                    className="bg-amber-400"
                  />
                  <Legend
                    label="Blocked"
                    value={ipdStats.blocked + ipdStats.reserved}
                    className="bg-muted-foreground/40"
                  />
                </div>
              </div>
              <ul className="space-y-2.5">
                {wards
                  .filter((ward) => ward.total > 0)
                  .sort((a, b) => b.occupancy - a.occupancy)
                  .slice(0, 6)
                  .map((ward) => (
                    <li key={ward.id}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="truncate font-medium">
                          {ward.name}
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          {ward.occupied}/{ward.total}
                        </span>
                      </div>
                      <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
                        <span
                          className={cn(
                            "h-full",
                            ward.occupancy >= 85 ? "bg-amber-500" : "bg-primary"
                          )}
                          style={{
                            width: `${(ward.occupied / ward.total) * 100}%`,
                          }}
                        />
                        <span
                          className="h-full bg-amber-300/80"
                          style={{
                            width: `${(ward.cleaning / ward.total) * 100}%`,
                          }}
                        />
                      </div>
                    </li>
                  ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      ) : null}

      {/* ── Lower row: ER, clinic load, movements, patients ──────────────── */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {er ? (
          <Panel
            title="Emergency board"
            description="Live attendances by acuity"
            contentClassName="p-2"
            action={
              <Link
                href="/emergency"
                className="text-xs font-medium text-primary hover:underline"
              >
                Open ER
              </Link>
            }
          >
            {er.rows.length === 0 ? (
              <EmptyLine
                icon={CheckCircle2}
                text="No patients in the department."
              />
            ) : (
              <ul className="divide-y">
                {er.rows.slice(0, 5).map((visit) => (
                  <li key={visit.id}>
                    <Link
                      href={`/emergency/${visit.id}`}
                      className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/60"
                    >
                      <TriageBadge level={visit.triageLevel} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {visit.patient.firstName} {visit.patient.lastName}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {visit.chiefComplaint}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "text-xs tabular-nums",
                          (visit.beyondTarget ?? 0) > 0
                            ? "font-medium text-rose-600 dark:text-rose-400"
                            : "text-muted-foreground"
                        )}
                      >
                        {formatWait(visit.waitingMinutes)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        ) : null}

        {clinic && doctorLoad.size > 0 && !isDoctorView ? (
          <Panel
            title="Clinic load by doctor"
            description="Today's OPD progress"
          >
            <ul className="space-y-4">
              {[...doctorLoad.values()]
                .sort((a, b) => b.total - a.total)
                .slice(0, 5)
                .map((doctor) => (
                  <li key={doctor.name} className="flex items-center gap-3">
                    <Avatar className="size-8">
                      <AvatarFallback className="bg-brand-soft text-[10px] font-semibold text-primary">
                        {initials(doctor.name.replace(/^Dr\.?\s+/i, ""))}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium">
                          {doctor.name}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {doctor.seen}/{doctor.total}
                        </p>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{
                            width: `${doctor.total ? (doctor.seen / doctor.total) * 100 : 0}%`,
                          }}
                        />
                      </div>
                      <p className="mt-1 truncate text-[11px] text-muted-foreground">
                        {doctor.speciality ?? "General"} · {doctor.waiting}{" "}
                        waiting
                        {doctor.active ? ` · ${doctor.active} in room` : ""}
                      </p>
                    </div>
                  </li>
                ))}
            </ul>
          </Panel>
        ) : null}

        {movements && movements.length > 0 ? (
          <Panel
            title="Admissions & discharges"
            description="Last 72 hours"
            contentClassName="p-2"
          >
            <ul className="divide-y">
              {movements.map((row) => {
                const discharged = Boolean(row.dischargedAt)
                return (
                  <li key={row.id}>
                    <Link
                      href={`/ipd/${row.id}`}
                      className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/60"
                    >
                      <span
                        className={cn(
                          "grid size-8 place-items-center rounded-lg",
                          discharged
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "bg-sky-500/10 text-sky-700 dark:text-sky-400"
                        )}
                      >
                        <BedDouble className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {row.patient.firstName} {row.patient.lastName}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {discharged ? "Discharged" : "Admitted"}
                          {row.bed
                            ? ` · ${row.bed.ward.name} ${row.bed.code}`
                            : ""}
                        </span>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatRelative(
                          discharged ? row.dischargedAt! : row.admittedAt
                        )}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </Panel>
        ) : null}

        {recentPatients ? (
          <Panel
            title="Recently registered"
            description="Newest records in the patient index"
            contentClassName="p-2"
            action={
              <Link
                href="/patients"
                className="text-xs font-medium text-primary hover:underline"
              >
                All patients
              </Link>
            }
          >
            {recentPatients.length === 0 ? (
              <EmptyLine icon={Users} text="No patients registered yet." />
            ) : (
              <ul className="divide-y">
                {recentPatients.map((patient) => (
                  <li key={patient.id}>
                    <Link
                      href={`/patients/${patient.id}`}
                      className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/60"
                    >
                      <Avatar className="size-8">
                        <AvatarFallback className="text-[10px] font-medium">
                          {initials(`${patient.firstName} ${patient.lastName}`)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {patient.firstName} {patient.lastName}
                        </span>
                        <span className="block font-mono text-[11px] text-muted-foreground">
                          {patient.mrn}
                        </span>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatRelative(patient.registeredAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        ) : null}

        <Panel title="Shortcuts" description="Modules available to your role">
          <div className="grid grid-cols-2 gap-2">
            {shortcuts.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors hover:border-primary/30 hover:bg-accent/40"
              >
                <item.icon className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
                <span className="min-w-0 truncate">
                  {SHORT_LABELS[item.title] ?? item.title}
                </span>
              </Link>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  )
}

// ─── Building blocks ────────────────────────────────────────────────────────

function Panel({
  title,
  description,
  action,
  children,
  className,
  contentClassName,
}: {
  title: string
  description?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
  contentClassName?: string
}) {
  return (
    <section
      className={cn("flex flex-col rounded-lg border bg-card", className)}
    >
      <header className="flex items-start justify-between gap-3 px-4 pt-4 pb-3">
        <div className="min-w-0">
          <h2 className="text-[0.92rem] font-semibold tracking-tight">
            {title}
          </h2>
          {description ? (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0 pt-0.5">{action}</div> : null}
      </header>
      <div className={cn("flex-1 px-4 pb-4", contentClassName)}>{children}</div>
    </section>
  )
}

function Figure({
  label,
  value,
  hint,
  swatch,
  dashed,
}: {
  label: string
  value: string
  hint?: string
  swatch?: string
  dashed?: boolean
}) {
  return (
    <div>
      <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        {swatch ? (
          <span
            className="inline-block h-0.5 w-3 rounded-full"
            style={{
              background: dashed
                ? `repeating-linear-gradient(90deg, ${swatch} 0 3px, transparent 3px 5px)`
                : swatch,
            }}
          />
        ) : null}
        {label}
      </p>
      <p className="mt-0.5 text-lg font-semibold tracking-tight tabular-nums">
        {value}
        {hint ? (
          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
            {hint}
          </span>
        ) : null}
      </p>
    </div>
  )
}

const TONE_DOT: Record<AttentionItem["tone"], string> = {
  danger: "bg-rose-500 shadow-[0_0_0_3px] shadow-rose-500/15",
  warning: "bg-amber-500 shadow-[0_0_0_3px] shadow-amber-500/15",
  info: "bg-sky-500 shadow-[0_0_0_3px] shadow-sky-500/15",
  neutral:
    "bg-muted-foreground/50 shadow-[0_0_0_3px] shadow-muted-foreground/10",
}

const TONE_COUNT: Record<AttentionItem["tone"], string> = {
  danger: "bg-rose-500/10 text-rose-700 dark:text-rose-400",
  warning: "bg-amber-500/12 text-amber-800 dark:text-amber-400",
  info: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  neutral: "bg-muted text-muted-foreground",
}

function AttentionList({ items }: { items: AttentionItem[] }) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
        <span className="grid size-10 place-items-center rounded-full bg-emerald-500/10 text-emerald-600">
          <CheckCircle2 className="size-5" />
        </span>
        <p className="text-sm font-medium">All clear</p>
        <p className="max-w-56 text-xs text-muted-foreground">
          Nothing in your queues is waiting on action right now.
        </p>
      </div>
    )
  }
  return (
    <ul className="space-y-0.5">
      {items.slice(0, 7).map((item) => (
        <li key={item.key}>
          <Link
            href={item.href}
            className="group flex items-center gap-3 rounded-lg px-2.5 py-2.5 transition-colors hover:bg-muted/60"
          >
            <span
              className={cn(
                "size-2 shrink-0 rounded-full",
                TONE_DOT[item.tone]
              )}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.84rem] font-medium">
                {item.label}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {item.module} · {item.detail}
              </span>
            </span>
            <span
              className={cn(
                "min-w-7 rounded-md px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums",
                TONE_COUNT[item.tone]
              )}
            >
              {item.count}
            </span>
            <ChevronRight className="size-3.5 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
    </ul>
  )
}

type ClinicRow = NonNullable<
  Awaited<ReturnType<typeof listAppointments>>
>["rows"][number]

function ClinicTable({
  rows,
  timezone,
  showDoctor,
}: {
  rows: ClinicRow[]
  timezone: string
  showDoctor: boolean
}) {
  if (rows.length === 0) {
    return (
      <div className="px-4 pb-6">
        <EmptyLine
          icon={CalendarCheck2}
          text="No appointments on today's sheet."
        />
      </div>
    )
  }
  const time = new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: timezone,
  })
  return (
    <DataGrid
      columns={[
        { id: "time", header: "Time" },
        { id: "patient", header: "Patient" },
        { id: "doctor", header: "Doctor" },
        { id: "visit", header: "Visit" },
        { id: "status", header: "Status", align: "right" },
      ]}
      rows={rows.map((row) => ({
        id: String(row.id),
        className: "relative",
        cells: {
          time: (
            <>
              <span className="font-medium tabular-nums">
                {time.format(row.scheduledStart)}
              </span>
              {row.opdToken ? (
                <span className="ml-2 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                  T{row.opdToken.tokenNo}
                </span>
              ) : null}
            </>
          ),
          patient: (
            <>
              <Link
                href={`/appointments/${row.id}`}
                className="block after:absolute after:inset-0"
              >
                <span className="block truncate font-medium">
                  {row.patient.firstName} {row.patient.lastName}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  <span className="font-mono">{row.patient.mrn}</span>
                  {row.reason ? ` · ${row.reason}` : ""}
                </span>
              </Link>
            </>
          ),
          doctor: (
            <>
              <span className="block truncate">
                {row.doctorProfile.user.name}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {row.doctorProfile.department?.name ??
                  row.doctorProfile.speciality}
              </span>
            </>
          ),
          visit: <>{row.type.replace(/_/g, " ").toLowerCase()}</>,
          status: (
            <>
              <AppointmentStatusBadge status={row.status} />
            </>
          ),
        },
      }))}
    />
  )
}

function OccupancyRing({ value }: { value: number }) {
  const radius = 30
  const circumference = 2 * Math.PI * radius
  const clamped = Math.max(0, Math.min(100, value))
  return (
    <div className="relative grid size-20 shrink-0 place-items-center">
      <svg viewBox="0 0 72 72" className="size-20 -rotate-90">
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke="var(--muted)"
          strokeWidth="7"
        />
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke={clamped >= 85 ? "var(--chart-3)" : "var(--primary)"}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={`${(clamped / 100) * circumference} ${circumference}`}
        />
      </svg>
      <span className="absolute text-center">
        <span className="block text-lg leading-none font-semibold tabular-nums">
          {clamped}%
        </span>
        <span className="text-[10px] text-muted-foreground">occupied</span>
      </span>
    </div>
  )
}

function Legend({
  label,
  value,
  className,
}: {
  label: string
  value: number
  className: string
}) {
  return (
    <div className="flex items-center gap-2">
      <span className={cn("size-2 rounded-full", className)} />
      <span className="text-muted-foreground">{label}</span>
      <span className="ml-auto font-medium tabular-nums">{value}</span>
    </div>
  )
}

function EmptyLine({
  icon: Icon,
  text,
}: {
  icon: React.ComponentType<{ className?: string }>
  text: string
}) {
  return (
    <div className="flex items-center gap-2 px-2 py-6 text-sm text-muted-foreground">
      <Icon className="size-4" />
      {text}
    </div>
  )
}

function formatWait(minutes: number) {
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ${minutes % 60}m`
  return `${Math.floor(hours / 24)}d`
}

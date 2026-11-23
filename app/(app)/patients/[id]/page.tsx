import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import {
  BedDouble,
  CalendarDays,
  FlaskConical,
  Ruler,
  IdCard,
  Mail,
  MapPin,
  Phone,
  Pill,
  ShieldAlert,
  Stethoscope,
  UserPen,
} from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PatientAccountCard } from "@/components/billing/billing-panel"
import { VitalsQuickStats } from "@/components/emr/vitals-quick-stats"
import { BmiLegend, VitalsTrend } from "@/components/emr/vitals-trend"
import { toVitalsPoints } from "@/lib/clinical/vitals"
import { Separator } from "@/components/ui/separator"
import { PageHeader } from "@/components/page-header"
import { ArchivePatientButton } from "@/components/patients/patient-record-actions"
import { StatusBadge } from "@/components/clinical/labels"
import { AppointmentStatusBadge } from "@/components/clinical/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { getPatient } from "@/lib/queries/patients"
import { getPatientAppointments } from "@/lib/queries/appointments"
import { getPatientClinicalSummary } from "@/lib/queries/emr"
import { getPatientDiagnostics } from "@/lib/queries/diagnostics"
import { getFormulary, getPatientPrescriptions } from "@/lib/queries/pharmacy"
import { getPatientTransfusions } from "@/lib/queries/bloodbank"
import { CriticalAlertList } from "@/components/diagnostics/alert-list"
import { ResultsPanel } from "@/components/diagnostics/results-panel"
import { PrescriptionWriter } from "@/components/pharmacy/prescription-writer"
import { TriageBadge, SurgeryStatusBadge } from "@/components/criticalcare/status-badges"
import { listErVisits } from "@/lib/queries/emergency"
import { getPatientSurgery } from "@/lib/queries/ot"
import {
  BloodGroupTag,
  PrescriptionStatusBadge,
  TransfusionStatusBadge,
  UrgencyBadge,
} from "@/components/pharmacy/status-badges"
import { logPhiView } from "@/lib/audit/phi"
import {
  calculateAge,
  formatDate,
  formatDateTime,
  initials,
  maskId,
} from "@/lib/format"
import { BLOOD_GROUP_LABELS, GENDER_LABELS } from "@/lib/validation/patient"

export const metadata: Metadata = { title: "Patient record" }
export const dynamic = "force-dynamic"

function Field({
  label,
  value,
  icon: Icon,
}: {
  label: string
  value: React.ReactNode
  icon?: React.ElementType
}) {
  return (
    <div className="space-y-0.5">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {Icon ? <Icon className="size-3" /> : null}
        {label}
      </p>
      <p className="text-sm">{value ?? "—"}</p>
    </div>
  )
}

export default async function PatientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const context = await requirePermission("patient:read", {
    nextPath: `/patients/${id}`,
  })

  const [patient, visits, clinical] = await Promise.all([
    getPatient(context, id),
    getPatientAppointments(context, id),
    getPatientClinicalSummary(context, id),
  ])
  const [diagnostics, prescriptions, formulary, transfusions] = await Promise.all([
    getPatientDiagnostics(context, id, { limit: 6 }),
    context.can("prescription:read")
      ? getPatientPrescriptions(context, id, { limit: 5 })
      : Promise.resolve([]),
    context.can("prescription:create") ? getFormulary(context) : Promise.resolve([]),
    context.can("bloodbank:read")
      ? getPatientTransfusions(context, id, { limit: 4 })
      : Promise.resolve([]),
  ])
  if (!patient) notFound()

  const [erVisits, surgeries] = await Promise.all([
    context.can("emergency:read")
      ? listErVisits(context, { scope: "all", q: patient.mrn })
      : Promise.resolve([]),
    context.can("ot:read") ? getPatientSurgery(context, { patientId: id }) : Promise.resolve([]),
  ])

  // PHI read is a regulated event — record it.
  await logPhiView(context, {
    patientId: patient.id,
    entityLabel: `Patient ${patient.mrn}`,
    path: `/patients/${patient.id}`,
  })

  const age = calculateAge(patient.dateOfBirth)
  const canUpdate = context.can("patient:update")

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${patient.firstName} ${patient.lastName}`}
        description={`${patient.mrn} · ${patient.status.toLowerCase()} record · registered ${formatDate(
          patient.registeredAt
        )}`}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Patients", href: "/patients" },
          { label: patient.mrn },
        ]}
        actions={
          <>
            {context.can("patient:delete") ? (
              <ArchivePatientButton
                patientId={patient.id}
                patientName={`${patient.firstName} ${patient.lastName}`}
                archived={Boolean(patient.deletedAt)}
              />
            ) : null}
            {canUpdate && !patient.deletedAt ? (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/patients/${patient.id}/edit`}>
                  <UserPen /> Edit record
                </Link>
              </Button>
            ) : null}
            <Button size="sm" variant="outline" asChild>
              <Link href="/patients">Back to list</Link>
            </Button>
          </>
        }
      />

      {patient.deletedAt ? (
        <div className="flex items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          <ShieldAlert className="size-4 shrink-0" />
          <p>
            This record was archived on {formatDate(patient.deletedAt)}. It is read-only and hidden
            from lists and booking until restored.
          </p>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Identity card */}
        <Card className="lg:col-span-1">
          <CardContent className="space-y-4 pt-5">
            <div className="flex items-center gap-3">
              <Avatar className="size-14">
                <AvatarFallback className="text-base">
                  {initials(`${patient.firstName} ${patient.lastName}`)}
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="font-medium">
                  {patient.firstName} {patient.middleName} {patient.lastName}
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  {patient.mrn}
                </p>
                <div className="mt-1 flex items-center gap-1.5">
                  <StatusBadge status={patient.status} />
                  <Badge variant="outline" className="text-[10px] font-normal">
                    {BLOOD_GROUP_LABELS[patient.bloodGroup]}
                  </Badge>
                </div>
              </div>
            </div>

            <Separator />

            <div className="grid grid-cols-2 gap-3">
              <Field label="Age" value={age !== null ? `${age} years` : "—"} />
              <Field label="Gender" value={GENDER_LABELS[patient.gender]} />
              <Field
                label="Date of birth"
                value={formatDate(patient.dateOfBirth)}
              />
              <Field
                label="Registered by"
                value={patient.registeredBy?.name ?? "—"}
              />
            </div>

            <Separator />

            <div className="space-y-2.5">
              <Field
                label="Mobile"
                icon={Phone}
                value={
                  patient.phone ? (
                    <span className="tabular-nums">{patient.phone}</span>
                  ) : (
                    "—"
                  )
                }
              />
              <Field label="Email" icon={Mail} value={patient.email ?? "—"} />
              <Field
                label="Address"
                icon={MapPin}
                value={
                  [
                    patient.addressLine1,
                    patient.city,
                    patient.state,
                    patient.postalCode,
                  ]
                    .filter(Boolean)
                    .join(", ") || "—"
                }
              />
              <Field
                label={patient.nationalIdType ?? "National ID"}
                icon={IdCard}
                value={patient.nationalId ? maskId(patient.nationalId) : "—"}
              />
            </div>
          </CardContent>
        </Card>

        {/* Clinical + operations */}
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Emergency &amp; theatre</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {erVisits.length === 0 && surgeries.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No emergency attendances or surgical cases.
                </p>
              ) : null}
              {erVisits.slice(0, 5).map((visit) => (
                <div
                  key={visit.id}
                  className="flex flex-wrap items-center gap-1.5 rounded-md border p-2 text-[11px]"
                >
                  <TriageBadge level={visit.triageLevel} />
                  <Link href={`/emergency/${visit.id}`} className="font-mono hover:underline">
                    {visit.erNo}
                  </Link>
                  <span className="text-muted-foreground truncate">{visit.chiefComplaint}</span>
                  <span className="text-muted-foreground ml-auto">
                    {formatDateTime(visit.arrivalAt)} · {visit.status.toLowerCase().replace(/_/g, " ")}
                  </span>
                </div>
              ))}
              {surgeries.map((surgery) => (
                <div
                  key={surgery.id}
                  className="flex flex-wrap items-center gap-1.5 rounded-md border p-2 text-[11px]"
                >
                  <SurgeryStatusBadge status={surgery.status} />
                  <Link href={`/ot/${surgery.id}`} className="font-medium hover:underline">
                    {surgery.procedureName}
                  </Link>
                  <span className="text-muted-foreground ml-auto">
                    {formatDateTime(surgery.plannedStart)}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Emergency contact
              </CardTitle>
            </CardHeader>
            <CardContent>
              {patient.emergencyContactName ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Field label="Name" value={patient.emergencyContactName} />
                  <Field
                    label="Relationship"
                    value={patient.emergencyContactRelation ?? "—"}
                  />
                  <Field
                    label="Phone"
                    value={
                      patient.emergencyContactPhone ? (
                        <span className="tabular-nums">
                          {patient.emergencyContactPhone}
                        </span>
                      ) : (
                        "—"
                      )
                    }
                  />
                </div>
              ) : (
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <ShieldAlert className="size-3.5" /> No emergency contact
                  recorded.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <Stethoscope className="size-3.5" /> Clinical snapshot
              </CardTitle>
              {context.can("ipd:admit") &&
              !patient.deletedAt &&
              !clinical.activeAdmission ? (
                <Button asChild size="xs" variant="outline">
                  <Link href={`/ipd/new?patientId=${patient.id}`}>
                    <BedDouble /> Admit
                  </Link>
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {clinical.activeAdmission ? (
                <div className="rounded-md border border-blue-500/40 bg-blue-500/5 p-2.5">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <BedDouble className="size-3.5" /> Currently admitted
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    <Link
                      href={`/ipd/${clinical.activeAdmission.id}`}
                      className="font-mono hover:underline"
                    >
                      {clinical.activeAdmission.admissionNo}
                    </Link>
                    {" · "}
                    {clinical.activeAdmission.ward?.name ?? "—"}
                    {clinical.activeAdmission.bed
                      ? ` · bed ${clinical.activeAdmission.bed.code}`
                      : ""}
                    {" · since "}
                    {formatDate(clinical.activeAdmission.admittedAt)}
                  </p>
                  {clinical.activeAdmission.reason ? (
                    <p className="mt-0.5 text-muted-foreground">
                      {clinical.activeAdmission.reason}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="text-muted-foreground">Not currently admitted.</p>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="mb-1 font-medium text-muted-foreground">
                    Active diagnoses
                  </p>
                  {clinical.activeDiagnoses.length === 0 ? (
                    <p className="text-muted-foreground">None recorded.</p>
                  ) : (
                    <ul className="space-y-0.5">
                      {clinical.activeDiagnoses.map((diagnosis) => (
                        <li key={diagnosis.id}>
                          {diagnosis.code ? (
                            <span className="mr-1 rounded bg-muted px-1 font-mono text-[10px]">
                              {diagnosis.code}
                            </span>
                          ) : null}
                          {diagnosis.description}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <p className="mb-1 font-medium text-muted-foreground">
                    Latest observations
                  </p>
                  {clinical.latestVitals ? (
                    <p className="tabular-nums">
                      {clinical.latestVitals.temperatureC
                        ? `${clinical.latestVitals.temperatureC}°C · `
                        : ""}
                      {clinical.latestVitals.pulse
                        ? `${clinical.latestVitals.pulse} bpm · `
                        : ""}
                      {clinical.latestVitals.systolic
                        ? `${clinical.latestVitals.systolic}/${clinical.latestVitals.diastolic} mmHg · `
                        : ""}
                      {clinical.latestVitals.spo2
                        ? `${clinical.latestVitals.spo2}%`
                        : ""}
                      {clinical.latestVitals.weightKg
                        ? ` · ${clinical.latestVitals.weightKg} kg`
                        : ""}
                      <span className="block text-muted-foreground">
                        {formatDateTime(clinical.latestVitals.recordedAt)}
                      </span>
                    </p>
                  ) : (
                    <p className="text-muted-foreground">
                      No observations yet.
                    </p>
                  )}
                  <p className="mt-1 text-muted-foreground">
                    {clinical.pendingOrders} order
                    {clinical.pendingOrders === 1 ? "" : "s"} pending
                  </p>
                </div>
              </div>

              {clinical.recentEncounters.length > 0 ? (
                <div>
                  <p className="mb-1 font-medium text-muted-foreground">
                    Recent encounters
                  </p>
                  <div className="space-y-1">
                    {clinical.recentEncounters.map((encounter) => (
                      <Link
                        key={encounter.id}
                        href={`/encounters/${encounter.id}`}
                        className="flex items-center justify-between gap-2 rounded-md border px-2 py-1 hover:bg-muted/40"
                      >
                        <span className="font-mono text-[10px]">
                          {encounter.encounterNo}
                        </span>
                        <span className="truncate text-muted-foreground">
                          {encounter.doctorProfile?.user.name ?? encounter.type}
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          {formatDate(encounter.startedAt)}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <Ruler className="size-3.5" /> Growth &amp; measurements
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <VitalsQuickStats
                points={toVitalsPoints(clinical.vitalsHistory)}
                ageYears={calculateAge(patient.dateOfBirth)}
              />
              <VitalsTrend
                points={toVitalsPoints(clinical.vitalsHistory)}
                ageYears={calculateAge(patient.dateOfBirth)}
              />
              <BmiLegend />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <FlaskConical className="size-3.5" /> Investigations
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {diagnostics.alerts.length > 0 ? (
                <div className="rounded-md border border-destructive/40 bg-destructive/5 p-2.5">
                  <p className="mb-1 text-xs font-medium">
                    Open critical results
                  </p>
                  <CriticalAlertList
                    alerts={diagnostics.alerts.map((alert) => ({
                      ...alert,
                      patient: {
                        id: patient.id,
                        mrn: patient.mrn,
                        firstName: patient.firstName,
                        lastName: patient.lastName,
                      },
                      order: null,
                      study: null,
                    }))}
                    canAcknowledge={context.can("emr:read")}
                  />
                </div>
              ) : null}
              <ResultsPanel
                labOrders={diagnostics.labOrders.map((order) => ({
                  ...order,
                  labItems: order.labItems.map((item) => ({
                    ...item,
                    value: item.value == null ? null : Number(item.value),
                    refLow: item.refLow == null ? null : Number(item.refLow),
                    refHigh: item.refHigh == null ? null : Number(item.refHigh),
                  })),
                }))}
                studies={diagnostics.studies}
                compact
              />
            </CardContent>
          </Card>

          {context.can("prescription:read") || transfusions.length > 0 ? (
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                  <Pill className="size-3.5" /> Medications & blood
                </CardTitle>
                {context.can("prescription:create") ? (
                  <PrescriptionWriter patientId={patient.id} drugs={formulary} />
                ) : null}
              </CardHeader>
              <CardContent className="space-y-2">
                {prescriptions.length === 0 ? (
                  <p className="text-muted-foreground text-xs">
                    No prescriptions on record.
                  </p>
                ) : (
                  prescriptions.map((prescription) => (
                    <div
                      key={prescription.id}
                      className="rounded-md border p-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/pharmacy/${prescription.id}`}
                          className="font-mono text-[11px] hover:underline"
                        >
                          {prescription.prescriptionNo}
                        </Link>
                        <PrescriptionStatusBadge status={prescription.status} />
                        <span className="text-muted-foreground ml-auto text-[10px]">
                          {formatDateTime(prescription.prescribedAt)}
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-0.5 text-[11px]">
                        {prescription.items
                          .slice(0, 4)
                          .map((item) => item.drugName)
                          .join(", ")}
                        {prescription.items.length > 4
                          ? ` +${prescription.items.length - 4}`
                          : ""}
                      </p>
                    </div>
                  ))
                )}

                {transfusions.length > 0 ? (
                  <div className="space-y-1 border-t pt-2">
                    {transfusions.map((request) => (
                      <div
                        key={request.id}
                        className="flex flex-wrap items-center gap-1.5 text-[11px]"
                      >
                        <Link
                          href={`/blood-bank/${request.id}`}
                          className="font-mono hover:underline"
                        >
                          {request.requestNo}
                        </Link>
                        <BloodGroupTag group={request.bloodGroup} />
                        <span className="text-muted-foreground">
                          {request.unitsRequested} ×{" "}
                          {request.component.replace(/_/g, " ").toLowerCase()}
                        </span>
                        <TransfusionStatusBadge status={request.status} />
                        <UrgencyBadge urgency={request.urgency} />
                      </div>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {context.can("billing:read") ? (
            <PatientAccountCard
              context={context}
              patientId={patient.id}
              patientName={`${patient.firstName} ${patient.lastName}`}
            />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Appointments
                </CardTitle>
                {context.can("appointment:create") ? (
                  <Button asChild size="xs" variant="outline">
                    <Link href={`/appointments/new`}>
                      <CalendarDays /> Book
                    </Link>
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-2.5">
                {visits.upcoming.length === 0 && visits.past.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No appointments on record.
                  </p>
                ) : null}

                {visits.upcoming.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Upcoming
                    </p>
                    {visits.upcoming.map((visit) => (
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
                        <AppointmentStatusBadge status={visit.status} />
                      </div>
                    ))}
                  </div>
                ) : null}

                {visits.past.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Recent
                    </p>
                    {visits.past.map((visit) => (
                      <div
                        key={visit.id}
                        className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1 text-xs"
                      >
                        <Link
                          href={`/appointments/${visit.id}`}
                          className="font-mono hover:underline"
                        >
                          {visit.appointmentNo}
                        </Link>
                        <span className="truncate text-muted-foreground">
                          {visit.doctorProfile.user.name}
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          {formatDateTime(visit.scheduledStart)}
                        </span>
                        <AppointmentStatusBadge status={visit.status} />
                      </div>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">
                  Record metadata
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs">
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Facility</span>
                  <span>{patient.facility?.name ?? "—"}</span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Registered</span>
                  <span>{formatDateTime(patient.registeredAt)}</span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Last updated</span>
                  <span>{formatDateTime(patient.updatedAt)}</span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Tags</span>
                  <span>{patient.tags ?? "—"}</span>
                </p>
              </CardContent>
            </Card>
          </div>

          {patient.notes ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Notes</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm whitespace-pre-wrap">{patient.notes}</p>
              </CardContent>
            </Card>
          ) : null}

          <p className="text-xs text-muted-foreground">
            This view was recorded in the audit trail as a protected health
            information access.
          </p>
        </div>
      </div>
    </div>
  )
}

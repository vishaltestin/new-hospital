import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import {
  BedDouble,
  CalendarDays,
  ClipboardList,
  FileText,
  FlaskConical,
  Pill,
  Stethoscope,
  UserRoundPlus,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { PageHeader } from "@/components/page-header"
import { AppointmentStatusBadge } from "@/components/clinical/status-badges"
import { NoteComposer } from "@/components/emr/note-composer"
import { DiagnosisPanel } from "@/components/emr/diagnosis-panel"
import { VitalsPanel } from "@/components/emr/vitals-panel"
import { OrdersPanel } from "@/components/emr/orders-panel"
import { CloseEncounterButton } from "@/components/emr/close-encounter-button"
import {
  ImagingOrderDialog,
  LabOrderDialog,
} from "@/components/diagnostics/order-dialogs"
import { ResultsPanel } from "@/components/diagnostics/results-panel"
import { PrescriptionWriter } from "@/components/pharmacy/prescription-writer"
import { PrescriptionStatusBadge } from "@/components/pharmacy/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { getEncounter } from "@/lib/queries/emr"
import { BillingPanel } from "@/components/billing/billing-panel"
import {
  getImagingCatalogue,
  getLabCatalogue,
  getPatientDiagnostics,
} from "@/lib/queries/diagnostics"
import { getFormulary, getPatientPrescriptions } from "@/lib/queries/pharmacy"
import { logPhiView } from "@/lib/audit/phi"
import { calculateAge, formatDateTime } from "@/lib/format"
import { BLOOD_GROUP_LABELS, GENDER_LABELS } from "@/lib/validation/patient"

export const metadata: Metadata = { title: "Clinical record" }
export const dynamic = "force-dynamic"

export default async function EncounterPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const context = await requirePermission("emr:read", {
    nextPath: `/encounters/${id}`,
  })

  const data = await getEncounter(context, id)
  if (!data) notFound()

  const { encounter, previous, patientFlags } = data

  const [diagnostics, labTests, imagingExams, prescriptions, formulary] =
    await Promise.all([
      getPatientDiagnostics(context, encounter.patientId, {
        encounterId: encounter.id,
      }),
      context.can("lab:order") ? getLabCatalogue(context) : Promise.resolve([]),
      context.can("radiology:order")
        ? getImagingCatalogue(context)
        : Promise.resolve([]),
      context.can("prescription:read")
        ? getPatientPrescriptions(context, encounter.patientId, { limit: 6 })
        : Promise.resolve([]),
      context.can("prescription:create")
        ? getFormulary(context)
        : Promise.resolve([]),
    ])

  await logPhiView(context, {
    patientId: encounter.patientId,
    entityLabel: `Encounter ${encounter.encounterNo}`,
    path: `/encounters/${encounter.id}`,
  })

  const canWrite = context.can("emr:create")
  const canSign = context.can("emr:sign")
  const canManageOrders = context.can("emr:update")
  const open = encounter.status !== "CLOSED"

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${encounter.patient.firstName} ${encounter.patient.lastName}`}
        description={`${encounter.encounterNo} · ${encounter.type} · ${
          encounter.doctorProfile?.user.name ?? "Unassigned"
        }${encounter.department ? ` · ${encounter.department.name}` : ""}`}
        icon={FileText}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Clinical records", href: "/emr" },
          { label: encounter.encounterNo },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={`/patients/${encounter.patientId}`}>
                <UserRoundPlus /> Patient record
              </Link>
            </Button>
            {open && encounter.admission ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/ipd/${encounter.admission.id}`}>
                  <BedDouble /> Admission
                </Link>
              </Button>
            ) : null}
            {open && !encounter.admission && context.can("ipd:admit") ? (
              <Button asChild size="sm" variant="outline">
                <Link
                  href={`/ipd/new?patientId=${encounter.patientId}&encounterId=${encounter.id}`}
                >
                  <BedDouble /> Admit
                </Link>
              </Button>
            ) : null}
            {open && canManageOrders ? (
              <CloseEncounterButton
                encounterId={encounter.id}
                draftCount={
                  encounter.notes.filter((note) => note.status === "DRAFT")
                    .length
                }
              />
            ) : null}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={open ? "secondary" : "outline"} className="font-normal">
          {encounter.status.replace(/_/g, " ").toLowerCase()}
        </Badge>
        <span className="text-xs text-muted-foreground">
          Started {formatDateTime(encounter.startedAt)}
          {encounter.closedAt
            ? ` · closed ${formatDateTime(encounter.closedAt)}`
            : ""}
        </span>
        {encounter.appointment ? (
          <Button asChild size="xs" variant="ghost">
            <Link href={`/appointments/${encounter.appointment.id}`}>
              <CalendarDays /> {encounter.appointment.appointmentNo}
              <AppointmentStatusBadge status={encounter.appointment.status} />
            </Link>
          </Button>
        ) : null}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <FileText className="size-3.5" /> Clinical notes
              </CardTitle>
            </CardHeader>
            <CardContent>
              <NoteComposer
                patientId={encounter.patientId}
                encounterId={encounter.id}
                admissionId={encounter.admission?.id}
                notes={encounter.notes}
                canWrite={canWrite && open}
                canSign={canSign && open}
                currentUserId={context.userId}
              />
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                  <ClipboardList className="size-3.5" /> Diagnoses
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DiagnosisPanel
                  patientId={encounter.patientId}
                  encounterId={encounter.id}
                  admissionId={encounter.admission?.id}
                  diagnoses={encounter.diagnoses}
                  canWrite={canWrite && open}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                  <ClipboardList className="size-3.5" /> Orders
                </CardTitle>
              </CardHeader>
              <CardContent>
                <OrdersPanel
                  patientId={encounter.patientId}
                  encounterId={encounter.id}
                  admissionId={encounter.admission?.id}
                  orders={encounter.orders}
                  canWrite={canWrite && open}
                  canManage={canManageOrders}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                  <FlaskConical className="size-3.5" /> Diagnostics
                </CardTitle>
                {open ? (
                  <div className="flex gap-1.5">
                    {context.can("lab:order") ? (
                      <LabOrderDialog
                        patientId={encounter.patientId}
                        encounterId={encounter.id}
                        admissionId={encounter.admission?.id}
                        tests={labTests.map((test) => ({
                          code: test.code,
                          name: test.name,
                          category: test.category,
                          specimen: test.specimen,
                          price: test.price.toString(),
                          unit: test.unit,
                          refText: test.refText,
                        }))}
                        currency={context.organization?.currency ?? "INR"}
                        locale={context.organization?.locale ?? "en-IN"}
                      />
                    ) : null}
                    {context.can("radiology:order") ? (
                      <ImagingOrderDialog
                        patientId={encounter.patientId}
                        encounterId={encounter.id}
                        admissionId={encounter.admission?.id}
                        exams={imagingExams.map((exam) => ({
                          code: exam.code,
                          name: exam.name,
                          modality: exam.modality,
                          bodyPart: exam.bodyPart,
                          price: exam.price.toString(),
                          preparation: exam.preparation,
                        }))}
                        currency={context.organization?.currency ?? "INR"}
                        locale={context.organization?.locale ?? "en-IN"}
                      />
                    ) : null}
                  </div>
                ) : null}
              </CardHeader>
              <CardContent>
                <ResultsPanel
                  labOrders={diagnostics.labOrders.map((order) => ({
                    ...order,
                    labItems: order.labItems.map((item) => ({
                      ...item,
                      value: item.value == null ? null : Number(item.value),
                      refLow: item.refLow == null ? null : Number(item.refLow),
                      refHigh:
                        item.refHigh == null ? null : Number(item.refHigh),
                    })),
                  }))}
                  studies={diagnostics.studies}
                />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <Pill className="size-3.5" /> Prescriptions
              </CardTitle>
              {open ? (
                <PrescriptionWriter
                  patientId={encounter.patientId}
                  encounterId={encounter.id}
                  admissionId={encounter.admission?.id}
                  drugs={formulary}
                  disabled={!context.can("prescription:create")}
                  disabledReason="You cannot prescribe."
                />
              ) : null}
            </CardHeader>
            <CardContent className="space-y-1.5">
              {prescriptions.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  Nothing prescribed for this patient yet.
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
                        {prescription.prescribedBy
                          ? ` · ${prescription.prescribedBy.name}`
                          : ""}
                      </span>
                    </div>
                    <div className="text-muted-foreground mt-0.5 space-y-0.5 text-[11px]">
                      {prescription.items.slice(0, 4).map((item) => (
                        <p key={item.id}>
                          {item.drugName} {item.strength} · {item.dose} ·{" "}
                          {item.frequency} · {item.durationDays}d
                          {item.dispensedQuantity > 0
                            ? ` · ${item.dispensedQuantity}/${item.quantity} dispensed`
                            : ""}
                        </p>
                      ))}
                      {prescription.items.length > 4 ? (
                        <p>+{prescription.items.length - 4} more</p>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Observations
              </CardTitle>
            </CardHeader>
            <CardContent>
              <VitalsPanel
                patientId={encounter.patientId}
                encounterId={encounter.id}
                admissionId={encounter.admission?.id}
                vitals={encounter.vitals}
                canRecord={(canWrite || context.can("nursing:record")) && open}
                ageYears={calculateAge(encounter.patient.dateOfBirth)}
              />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <p className="text-sm font-medium">
                <Link
                  href={`/patients/${encounter.patientId}`}
                  className="hover:underline"
                >
                  {encounter.patient.firstName} {encounter.patient.lastName}
                </Link>
              </p>
              <p className="font-mono text-muted-foreground">
                {encounter.patient.mrn}
              </p>
              <Separator className="my-1" />
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Age / sex</span>
                <span>
                  {calculateAge(encounter.patient.dateOfBirth) ?? "—"} ·{" "}
                  {GENDER_LABELS[encounter.patient.gender] ?? "—"}
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Blood group</span>
                <span>
                  {BLOOD_GROUP_LABELS[encounter.patient.bloodGroup] ?? "—"}
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Phone</span>
                <span className="tabular-nums">
                  {encounter.patient.phone ?? "—"}
                </span>
              </p>
              {patientFlags?.tags ? (
                <p className="flex flex-wrap gap-1 pt-1">
                  {patientFlags.tags.split(",").map((tag) => (
                    <Badge
                      key={tag}
                      variant="outline"
                      className="text-[10px] font-normal"
                    >
                      {tag.trim()}
                    </Badge>
                  ))}
                </p>
              ) : null}
            </CardContent>
          </Card>

          {encounter.admission ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                  <BedDouble className="size-3.5" /> Inpatient stay
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Admission</span>
                  <Link
                    href={`/ipd/${encounter.admission.id}`}
                    className="font-mono hover:underline"
                  >
                    {encounter.admission.admissionNo}
                  </Link>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Ward / bed</span>
                  <span>
                    {encounter.admission.ward?.name ?? "—"}
                    {encounter.admission.bed
                      ? ` · ${encounter.admission.bed.code}`
                      : ""}
                  </span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Since</span>
                  <span>{formatDateTime(encounter.admission.admittedAt)}</span>
                </p>
              </CardContent>
            </Card>
          ) : null}

          {previous.length > 0 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">
                  Earlier encounters
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {previous.map((visit) => (
                  <div
                    key={visit.id}
                    className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-[11px]"
                  >
                    <Link
                      href={`/encounters/${visit.id}`}
                      className="font-mono hover:underline"
                    >
                      {visit.encounterNo}
                    </Link>
                    <span className="truncate text-muted-foreground">
                      {visit.doctorProfile?.user.name ?? visit.type}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {formatDateTime(visit.startedAt)}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {context.can("billing:read") ? (
            <BillingPanel
              context={context}
              patientId={encounter.patientId}
              encounterId={encounter.id}
            />
          ) : null}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <Stethoscope className="size-3.5" /> Chart summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Notes</span>
                <span className="tabular-nums">{encounter.notes.length}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Unsigned</span>
                <span className="tabular-nums">
                  {
                    encounter.notes.filter((note) => note.status === "DRAFT")
                      .length
                  }
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Active orders</span>
                <span className="tabular-nums">
                  {
                    encounter.orders.filter(
                      (order) =>
                        !["COMPLETED", "CANCELLED"].includes(order.status)
                    ).length
                  }
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Observations</span>
                <span className="tabular-nums">{encounter.vitals.length}</span>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import {
  BedDouble,
  CalendarClock,
  FileText,
  IndianRupee,
  Printer,
  Stethoscope,
  UserRound,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { PageHeader } from "@/components/page-header"
import { prisma } from "@/lib/prisma"
import { BillingPanel } from "@/components/billing/billing-panel"
import {
  BedStatusBadge,
  OrderPriorityBadge,
  OrderStatusBadge,
  NoteStatusBadge,
} from "@/components/clinical/status-badges"
import { AdmissionActions } from "@/components/ipd/admission-actions"
import { requirePermission } from "@/lib/rbac/guard"
import { getAdmission, listAllocatableBeds } from "@/lib/queries/ipd"
import { getFormulary, getPatientPrescriptions } from "@/lib/queries/pharmacy"
import { PrescriptionWriter } from "@/components/pharmacy/prescription-writer"
import {
  CareLevelBadge,
  SurgeryStatusBadge,
} from "@/components/criticalcare/status-badges"
import {
  ChartObservationDialog,
  EndCriticalCareButton,
} from "@/components/icu/icu-forms"
import { getAdmissionCriticalCare } from "@/lib/queries/icu"
import { getPatientSurgery } from "@/lib/queries/ot"
import { getAdmissionMar, getIntakeOutput } from "@/lib/queries/nursing"
import { PrescriptionStatusBadge } from "@/components/pharmacy/status-badges"
import { logPhiView } from "@/lib/audit/phi"
import {
  calculateAge,
  formatCurrency,
  formatDate,
  formatDateTime,
} from "@/lib/format"
import {
  ADMISSION_TYPE_LABELS,
  DISCHARGE_TYPE_LABELS,
  NOTE_TYPE_LABELS,
  ORDER_TYPE_LABELS,
} from "@/lib/validation/clinical"
import { BLOOD_GROUP_LABELS, GENDER_LABELS } from "@/lib/validation/patient"

export const metadata: Metadata = { title: "Admission" }
export const dynamic = "force-dynamic"

export default async function AdmissionPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const context = await requirePermission("ipd:read", {
    nextPath: `/ipd/${id}`,
  })

  const data = await getAdmission(context, id)
  if (!data) notFound()

  const { admission, bedHistoryDays } = data
  const wards =
    admission.status === "ADMITTED" ? await listAllocatableBeds(context) : []

  const [prescriptions, formulary] = await Promise.all([
    context.can("prescription:read")
      ? getPatientPrescriptions(context, admission.patientId, { limit: 6 })
      : Promise.resolve([]),
    context.can("prescription:create")
      ? getFormulary(context)
      : Promise.resolve([]),
  ])

  const [criticalCare, surgeries, mar, fluid] = await Promise.all([
    context.can("icu:read")
      ? getAdmissionCriticalCare(context, admission.id)
      : Promise.resolve([]),
    context.can("ot:read")
      ? getPatientSurgery(context, { admissionId: admission.id })
      : Promise.resolve([]),
    context.can("nursing:read")
      ? getAdmissionMar(context, admission.id)
      : Promise.resolve({ rows: [], summary: null }),
    context.can("nursing:read")
      ? getIntakeOutput(context, { admissionId: admission.id })
      : Promise.resolve(null),
  ])
  const openStay = criticalCare.find((stay) => stay.endedAt === null) ?? null

  await logPhiView(context, {
    patientId: admission.patientId,
    entityLabel: `Admission ${admission.admissionNo}`,
    path: `/ipd/${admission.id}`,
  })

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const nights = Math.max(
    1,
    Math.round(
      ((admission.dischargedAt ?? new Date()).getTime() -
        admission.admittedAt.getTime()) /
        86_400_000
    )
  )
  const dailyRate = Number(admission.bed?.dailyRate ?? 0)
  // Bed charges are billed per calendar day (admission day included) and per
  // bed actually occupied, so the figure shown is what has really been posted.
  const postedBed = await prisma.serviceCharge.aggregate({
    where: {
      admissionId: admission.id,
      sourceType: "BED",
      status: { not: "CANCELLED" },
    },
    _sum: { netAmount: true },
    _count: { _all: true },
  })
  const postedBedAmount = Number(postedBed._sum.netAmount ?? 0)
  const postedBedDays = postedBed._count._all

  return (
    <div className="space-y-4">
      <PageHeader
        title={admission.admissionNo}
        description={`${admission.patient.firstName} ${admission.patient.lastName} · ${
          ADMISSION_TYPE_LABELS[admission.type]
        }${admission.ward ? ` · ${admission.ward.name}` : ""}${
          admission.bed ? ` · bed ${admission.bed.code}` : ""
        }`}
        icon={BedDouble}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "IPD", href: "/ipd" },
          { label: admission.admissionNo },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={`/print/discharge/${admission.id}`} target="_blank">
                <Printer />{" "}
                {admission.status === "DISCHARGED"
                  ? "Discharge summary"
                  : "Interim summary"}
              </Link>
            </Button>
            <AdmissionActions
              admissionId={admission.id}
              status={admission.status}
              currentBedId={admission.bed?.id ?? null}
              wards={wards}
              canTransfer={context.can("ipd:transfer")}
              canDischarge={context.can("ipd:discharge")}
            />
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant={admission.status === "ADMITTED" ? "secondary" : "outline"}
          className="font-normal"
        >
          {admission.status.toLowerCase()}
        </Badge>
        {admission.ward ? (
          <Badge variant="outline" className="gap-1 font-normal">
            {admission.ward.name}
            {admission.bed ? (
              <span className="font-mono">· {admission.bed.code}</span>
            ) : null}
          </Badge>
        ) : null}
        {admission.bed ? <BedStatusBadge status="OCCUPIED" /> : null}
        <span className="text-xs text-muted-foreground">
          Admitted {formatDateTime(admission.admittedAt)}
          {admission.dischargedAt
            ? ` · discharged ${formatDateTime(admission.dischargedAt)}`
            : ` · ${nights} night${nights === 1 ? "" : "s"}`}
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Stay summary
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground">
                  Reason for admission
                </p>
                <p className="text-sm">{admission.reason ?? "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  Admitting doctor
                </p>
                <p className="text-sm">
                  {admission.admittingDoctor?.name ?? "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Department</p>
                <p className="text-sm">{admission.department?.name ?? "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Expected stay</p>
                <p className="text-sm">
                  {admission.expectedStayDays
                    ? `${admission.expectedStayDays} days`
                    : "—"}
                </p>
              </div>
              <div>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <IndianRupee className="size-3" /> Deposit
                </p>
                <p className="text-sm">
                  {formatCurrency(admission.depositAmount.toString(), {
                    currency,
                    locale,
                  })}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  Bed charges so far
                </p>
                <p className="text-sm">
                  {postedBedDays > 0 ? (
                    <>
                      {formatCurrency(String(postedBedAmount), {
                        currency,
                        locale,
                      })}
                      <span className="text-xs text-muted-foreground">
                        {" "}
                        ({postedBedDays} bed-day{postedBedDays === 1 ? "" : "s"}{" "}
                        posted)
                      </span>
                    </>
                  ) : dailyRate > 0 ? (
                    <span className="text-muted-foreground">
                      None posted yet ·{" "}
                      {formatCurrency(String(dailyRate), { currency, locale })}
                      /day
                    </span>
                  ) : (
                    "—"
                  )}
                </p>
              </div>
              {admission.notes ? (
                <div className="sm:col-span-2">
                  <p className="text-xs text-muted-foreground">Notes</p>
                  <p className="text-sm whitespace-pre-wrap">
                    {admission.notes}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <Stethoscope className="size-3.5" /> Clinical notes
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {admission.clinicalNotes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No notes yet — open the encounter to document the stay.
                </p>
              ) : (
                admission.clinicalNotes.map((note) => (
                  <article key={note.id} className="rounded-md border p-2.5">
                    <header className="mb-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium">
                        {NOTE_TYPE_LABELS[
                          note.type as keyof typeof NOTE_TYPE_LABELS
                        ] ?? note.type}
                      </span>
                      <NoteStatusBadge status={note.status} />
                      <span className="text-[11px] text-muted-foreground">
                        {note.author?.name ?? "—"} ·{" "}
                        {formatDateTime(note.createdAt)}
                      </span>
                    </header>
                    {note.title ? (
                      <p className="text-sm font-medium">{note.title}</p>
                    ) : null}
                    <p className="line-clamp-4 text-xs whitespace-pre-wrap text-muted-foreground">
                      {note.body}
                    </p>
                  </article>
                ))
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Diagnoses</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {admission.diagnoses.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    None recorded.
                  </p>
                ) : (
                  admission.diagnoses.map((diagnosis) => (
                    <p
                      key={diagnosis.id}
                      className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs"
                    >
                      <span>
                        {diagnosis.code ? (
                          <span className="mr-1.5 rounded bg-muted px-1 font-mono text-[10px]">
                            {diagnosis.code}
                          </span>
                        ) : null}
                        {diagnosis.description}
                      </span>
                      <span className="text-muted-foreground capitalize">
                        {diagnosis.type.toLowerCase()}
                      </span>
                    </p>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">
                  Bed history
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {admission.assignments.map((assignment) => (
                  <div
                    key={assignment.id}
                    className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs"
                  >
                    <span>
                      {assignment.bed.ward.name} ·{" "}
                      <span className="font-mono">{assignment.bed.code}</span>
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {formatDate(assignment.startedAt)} →{" "}
                      {assignment.endedAt
                        ? formatDate(assignment.endedAt)
                        : "now"}
                    </span>
                  </div>
                ))}
                <p className="pt-1 text-[11px] text-muted-foreground">
                  {bedHistoryDays} bed-day{bedHistoryDays === 1 ? "" : "s"}{" "}
                  across {admission.assignments.length} assignment
                  {admission.assignments.length === 1 ? "" : "s"}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Medication chart
              </CardTitle>
              {context.can("prescription:create") ? (
                <PrescriptionWriter
                  patientId={admission.patientId}
                  encounterId={admission.encounters[0]?.id}
                  admissionId={admission.id}
                  drugs={formulary}
                />
              ) : null}
            </CardHeader>
            <CardContent className="space-y-1.5">
              {prescriptions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nothing prescribed.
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
                      <span className="ml-auto text-[10px] text-muted-foreground">
                        {formatDateTime(prescription.prescribedAt)}
                      </span>
                    </div>
                    <div className="mt-0.5 space-y-0.5 text-[11px] text-muted-foreground">
                      {prescription.items.map((item) => (
                        <p key={item.id}>
                          {item.drugName} {item.strength} · {item.dose} ·{" "}
                          {item.frequency} · {item.durationDays}d
                          {item.dispensedQuantity > 0
                            ? ` · ${item.dispensedQuantity}/${item.quantity} given`
                            : " · awaiting pharmacy"}
                        </p>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Critical care &amp; theatre
              </CardTitle>
              <div className="flex items-center gap-1">
                {context.can("icu:manage") && openStay ? (
                  <ChartObservationDialog
                    stayId={openStay.id}
                    trigger={
                      <Button size="xs" variant="outline">
                        Chart ICU
                      </Button>
                    }
                  />
                ) : null}
                {context.can("nursing:record") ? (
                  <Button asChild size="xs" variant="ghost">
                    <Link href={`/nursing?admissionId=${admission.id}`}>
                      Nursing station
                    </Link>
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {criticalCare.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No critical-care stay on this admission.
                </p>
              ) : (
                criticalCare.map((stay) => (
                  <div
                    key={stay.id}
                    className="space-y-0.5 rounded-md border p-2 text-[11px]"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CareLevelBadge level={stay.level} />
                      <span className="font-medium">
                        {stay.bed
                          ? `${stay.bed.ward.name} · ${stay.bed.code}`
                          : "no bed"}
                      </span>
                      <span className="text-muted-foreground">
                        {formatDateTime(stay.startedAt)}
                        {stay.endedAt
                          ? ` → ${formatDateTime(stay.endedAt)}`
                          : " · open"}
                      </span>
                      <Link
                        href={`/icu/${stay.id}`}
                        className="ml-auto underline-offset-2 hover:underline"
                      >
                        {stay._count.observations} observations
                      </Link>
                      {context.can("icu:manage") && !stay.endedAt ? (
                        <EndCriticalCareButton
                          stayId={stay.id}
                          trigger={
                            <Button size="xs" variant="ghost">
                              End
                            </Button>
                          }
                        />
                      ) : null}
                    </div>
                    {stay.ventilated ? (
                      <p className="text-muted-foreground">ventilated</p>
                    ) : null}
                  </div>
                ))
              )}

              {surgeries.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  No surgical cases booked.
                </p>
              ) : (
                surgeries.map((surgery) => (
                  <div
                    key={surgery.id}
                    className="flex flex-wrap items-center gap-1.5 rounded-md border p-2 text-[11px]"
                  >
                    <SurgeryStatusBadge status={surgery.status} />
                    <Link
                      href={`/ot/${surgery.id}`}
                      className="font-medium hover:underline"
                    >
                      {surgery.procedureName}
                    </Link>
                    <span className="text-muted-foreground">
                      {formatDateTime(surgery.plannedStart)}
                      {surgery.theatre ? ` · ${surgery.theatre.name}` : ""}
                      {surgery.surgeon ? ` · ${surgery.surgeon.name}` : ""}
                    </span>
                  </div>
                ))
              )}

              <div className="grid gap-2 border-t pt-2 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">
                    Medication chart
                  </p>
                  {mar.summary ? (
                    <p
                      className={
                        mar.summary.overdue > 0 ? "text-destructive" : ""
                      }
                    >
                      {mar.summary.due} due · {mar.summary.overdue} overdue ·{" "}
                      {mar.summary.given} given in 24 h
                    </p>
                  ) : (
                    <p className="text-muted-foreground">
                      not visible for your role
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    Fluids today
                  </p>
                  {fluid ? (
                    <p>
                      in {fluid.balance.intake} mL · out {fluid.balance.output}{" "}
                      mL · net {fluid.balance.balance > 0 ? "+" : ""}
                      {fluid.balance.balance} mL
                    </p>
                  ) : (
                    <p className="text-muted-foreground">
                      not visible for your role
                    </p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Orders</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {admission.orders.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No orders on this stay.
                </p>
              ) : (
                admission.orders.map((order) => (
                  <div
                    key={order.id}
                    className="flex flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs"
                  >
                    <span className="font-mono text-[10px]">
                      {order.orderNo}
                    </span>
                    <span className="font-medium">
                      {
                        ORDER_TYPE_LABELS[
                          order.type as keyof typeof ORDER_TYPE_LABELS
                        ]
                      }
                    </span>
                    <span className="truncate">{order.summary}</span>
                    <OrderPriorityBadge priority={order.priority} />
                    <OrderStatusBadge status={order.status} />
                    <span className="ml-auto text-muted-foreground tabular-nums">
                      {formatDateTime(order.orderedAt)}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {admission.dischargeSummary ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">
                  Discharge summary
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="text-xs text-muted-foreground">
                  {admission.dischargeType
                    ? DISCHARGE_TYPE_LABELS[
                        admission.dischargeType as keyof typeof DISCHARGE_TYPE_LABELS
                      ]
                    : "—"}{" "}
                  · {admission.dischargedBy?.name ?? "—"}
                  {admission.followUpDate
                    ? ` · follow-up ${formatDate(admission.followUpDate)}`
                    : ""}
                </p>
                <p className="whitespace-pre-wrap">
                  {admission.dischargeSummary}
                </p>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <p className="text-sm font-medium">
                <Link
                  href={`/patients/${admission.patientId}`}
                  className="hover:underline"
                >
                  {admission.patient.firstName} {admission.patient.lastName}
                </Link>
              </p>
              <p className="font-mono text-muted-foreground">
                {admission.patient.mrn}
              </p>
              <Separator />
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Age / sex</span>
                <span>
                  {calculateAge(admission.patient.dateOfBirth) ?? "—"} ·{" "}
                  {GENDER_LABELS[admission.patient.gender] ?? "—"}
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Blood group</span>
                <span>
                  {BLOOD_GROUP_LABELS[admission.patient.bloodGroup] ?? "—"}
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Phone</span>
                <span className="tabular-nums">
                  {admission.patient.phone ?? "—"}
                </span>
              </p>
              <Button asChild size="sm" variant="outline" className="w-full">
                <Link href={`/patients/${admission.patientId}`}>
                  <UserRound /> Patient record
                </Link>
              </Button>
            </CardContent>
          </Card>

          {context.can("billing:read") ? (
            <BillingPanel
              context={context}
              patientId={admission.patientId}
              patientName={`${admission.patient.firstName} ${admission.patient.lastName}`}
              admissionId={admission.id}
              active={admission.status === "ADMITTED"}
            />
          ) : null}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <FileText className="size-3.5" /> Encounters
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {admission.encounters.map((encounter) => (
                <Link
                  key={encounter.id}
                  href={`/encounters/${encounter.id}`}
                  className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs hover:bg-muted/40"
                >
                  <span className="font-mono text-[11px]">
                    {encounter.encounterNo}
                  </span>
                  <span className="text-muted-foreground">
                    {encounter._count.notes} notes · {encounter._count.vitals}{" "}
                    obs
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {formatDateTime(encounter.startedAt)}
                  </span>
                </Link>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <CalendarClock className="size-3.5" /> Latest observations
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-[11px]">
              {admission.vitals.length === 0 ? (
                <p className="text-sm text-muted-foreground">None recorded.</p>
              ) : (
                admission.vitals.slice(0, 6).map((vital) => (
                  <p
                    key={vital.id}
                    className="flex justify-between gap-2 tabular-nums"
                  >
                    <span className="text-muted-foreground">
                      {formatDateTime(vital.recordedAt)}
                    </span>
                    <span>
                      {vital.temperatureC ? `${vital.temperatureC}°C · ` : ""}
                      {vital.pulse ? `${vital.pulse} bpm · ` : ""}
                      {vital.systolic
                        ? `${vital.systolic}/${vital.diastolic} · `
                        : ""}
                      {vital.spo2 ? `${vital.spo2}%` : ""}
                      {vital.weightKg ? ` · ${vital.weightKg} kg` : ""}
                    </span>
                  </p>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

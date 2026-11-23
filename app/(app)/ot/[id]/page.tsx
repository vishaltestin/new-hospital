import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import {
  BedDouble,
  ClipboardCheck,
  FileText,
  HeartPulse,
  Scissors,
  Timer,
  UserRound,
} from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { SurgeryStatusBadge, UrgencyBadge } from "@/components/criticalcare/status-badges"
import {
  IntraOpForm,
  PostOpForm,
  PreOpChecklistForm,
  SurgeryActions,
} from "@/components/ot/ot-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { getSurgicalCase, listOtStaff, listTheatres } from "@/lib/queries/ot"
import { RescheduleSurgeryDialog } from "@/components/ot/reschedule-surgery-dialog"
import { calculateAge, formatDateTime, formatRelative } from "@/lib/format"
import { minutesSince } from "@/lib/criticalcare/rules"

export const metadata: Metadata = { title: "Surgical case" }
export const dynamic = "force-dynamic"

export default async function SurgicalCasePage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePermission("ot:read", { nextPath: "/ot" })
  const { id } = await params
  const [surgery, staff, theatres] = await Promise.all([
    getSurgicalCase(context, id),
    listOtStaff(context),
    listTheatres(context),
  ])
  if (!surgery) notFound()

  const canManage = context.permissions.includes("ot:manage")
  const canSchedule = context.permissions.includes("ot:schedule")
  const checklist = surgery.preOp
  const age = calculateAge(surgery.patient.dateOfBirth)
  const completed = surgery.status === "COMPLETED"

  return (
    <div className="space-y-4">
      <PageHeader
        title={surgery.procedureName}
        description={`${surgery.caseNo} · ${formatDateTime(surgery.plannedStart)}${surgery.theatre ? ` · ${surgery.theatre.code} ${surgery.theatre.name}` : " · theatre not assigned"}`}
        icon={Scissors}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Theatre", href: "/ot" },
          { label: surgery.caseNo },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href={`/patients/${surgery.patient.id}`}>
                <UserRound /> Patient
              </Link>
            </Button>
            {surgery.admission ? (
              <Button asChild size="sm" variant="ghost">
                <Link href={`/ipd/${surgery.admission.id}`}>
                  <BedDouble /> {surgery.admission.admissionNo}
                </Link>
              </Button>
            ) : null}
            {canSchedule && (surgery.status === "SCHEDULED" || surgery.status === "REQUESTED") ? (
              <RescheduleSurgeryDialog
                caseId={surgery.id}
                caseNo={surgery.caseNo}
                plannedStartISO={surgery.plannedStart.toISOString()}
                estimatedMinutes={surgery.estimatedMinutes}
                theatreId={surgery.theatreId}
                theatres={theatres.map((theatre) => ({
                  id: theatre.id,
                  code: theatre.code,
                  name: theatre.name,
                  isActive: theatre.isActive,
                }))}
              />
            ) : null}
            {canManage ? (
              <SurgeryActions
                caseId={surgery.id}
                status={surgery.status}
                ready={surgery.checklistReady}
              />
            ) : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <SurgeryStatusBadge status={surgery.status} />
        <UrgencyBadge urgency={surgery.urgency} />
        {surgery.asaGrade ? (
          <span className="bg-muted rounded px-1.5 py-0.5 text-[10px]">
            {surgery.asaGrade.replace("_", " ")}
          </span>
        ) : null}
        {surgery.checklistReady ? (
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-400">
            cleared to start
          </span>
        ) : (
          <span className="bg-amber-500/15 rounded px-1.5 py-0.5 text-[10px] text-amber-700 dark:text-amber-400">
            consent or PAC outstanding
          </span>
        )}
        {surgery.cancellationReason ? (
          <span className="text-destructive text-[11px]">
            Cancelled — {surgery.cancellationReason}
          </span>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Case</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-xs">
              <Field label="Patient" value={`${surgery.patient.firstName} ${surgery.patient.lastName}`} />
              <Field
                label="Age / sex"
                value={`${age !== null ? `${age} y` : "age unknown"} · ${surgery.patient.gender.toLowerCase()}`}
              />
              <Field label="UHID" value={surgery.patient.mrn} mono />
              <Field label="Blood group" value={surgery.patient.bloodGroup ?? "unknown"} />
              <Field label="Site" value={surgery.site ?? "not recorded"} />
              <Field label="Tariff code" value={surgery.procedureCode ?? "none"} mono />
              <Field label="Surgeon" value={surgery.surgeon?.name ?? "unassigned"} />
              <Field label="Anaesthetist" value={surgery.anaesthetist?.name ?? "unassigned"} />
              <Field label="Scrub nurse" value={surgery.scrubNurse?.name ?? "unassigned"} />
              <Field
                label="Circulating"
                value={surgery.circulatingNurse?.name ?? "unassigned"}
              />
              <Field
                label="Anaesthesia"
                value={surgery.anaesthesiaType?.toLowerCase().replace(/_/g, " ") ?? "not decided"}
              />
              <Field
                label="Blood reserved"
                value={`${surgery.bloodReservedUnits ?? 0} unit(s)`}
              />
              <Field label="Planned" value={formatDateTime(surgery.plannedStart)} />
              <Field
                label="Started"
                value={surgery.actualStart ? formatDateTime(surgery.actualStart) : "not yet"}
              />
              <Field
                label="Duration"
                value={
                  surgery.actualEnd
                    ? `${surgery.duration ?? 0} min`
                    : surgery.actualStart
                      ? `${minutesSince(surgery.actualStart)} min and running`
                      : `planned ${surgery.estimatedMinutes ?? 60} min`
                }
              />
              <Field label="Booked by" value={surgery.createdBy?.name ?? "—"} />
              {surgery.notes ? (
                <div className="col-span-2">
                  <p className="text-muted-foreground text-xs">Notes</p>
                  <p className="whitespace-pre-wrap">{surgery.notes}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Links</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {surgery.encounter ? (
                <Button asChild size="xs" variant="ghost" className="w-full justify-start">
                  <Link href={`/encounters/${surgery.encounter.id}`}>
                    <FileText /> Clinical chart {surgery.encounter.encounterNo}
                  </Link>
                </Button>
              ) : null}
              <Button asChild size="xs" variant="ghost" className="w-full justify-start">
                <Link href={`/blood-bank?q=${surgery.patient.mrn}`}>
                  <HeartPulse /> Blood bank
                </Link>
              </Button>
              <Button asChild size="xs" variant="ghost" className="w-full justify-start">
                <Link href={`/billing?q=${surgery.patient.mrn}`}>
                  <Timer /> Billing
                </Link>
              </Button>
            </CardContent>
          </Card>

          {surgery.postOp ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Recovery</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-xs">
                <Field label="Destination" value={surgery.postOp.destination.toLowerCase()} />
                <Field
                  label="Aldrete"
                  value={surgery.postOp.aldreteScore !== null ? String(surgery.postOp.aldreteScore) : "—"}
                />
                <Field
                  label="Pain"
                  value={surgery.postOp.painScore !== null ? `${surgery.postOp.painScore}/10` : "—"}
                />
                <Field
                  label="Recovery"
                  value={surgery.postOp.recoveryMinutes !== null ? `${surgery.postOp.recoveryMinutes} min` : "—"}
                />
                <Field label="Handed to" value={surgery.postOp.handoverTo?.name ?? "unassigned"} />
                <Field label="Recorded by" value={surgery.postOp.recordedBy?.name ?? "—"} />
                {surgery.postOp.notes ? (
                  <div className="col-span-2">
                    <p className="text-muted-foreground text-xs">Notes</p>
                    <p className="whitespace-pre-wrap">{surgery.postOp.notes}</p>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <ClipboardCheck className="size-3.5" /> Pre-operative checklist
              </CardTitle>
              {checklist?.checkedBy ? (
                <span className="text-muted-foreground text-[10px]">
                  {checklist.checkedBy.name} · {formatRelative(checklist.checkedAt ?? checklist.updatedAt)}
                </span>
              ) : null}
            </CardHeader>
            <CardContent>
              {canManage && !completed && surgery.status !== "CANCELLED" ? (
                <PreOpChecklistForm
                  caseId={surgery.id}
                  initial={
                    checklist
                      ? {
                          consentSigned: checklist.consentSigned,
                          consentBy: checklist.consentBy,
                          npoSinceISO: checklist.npoSince ? checklist.npoSince.toISOString() : null,
                          allergiesChecked: checklist.allergiesChecked,
                          siteMarked: checklist.siteMarked,
                          bloodArranged: checklist.bloodArranged,
                          investigationsReviewed: checklist.investigationsReviewed,
                          pacDone: checklist.pacDone,
                          asaGrade: checklist.asaGrade,
                          airwayAssessment: checklist.airwayAssessment,
                          notes: checklist.notes,
                        }
                      : null
                  }
                />
              ) : checklist ? (
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <Flag label="Consent" on={checklist.consentSigned} />
                  <Flag label="Allergies checked" on={checklist.allergiesChecked} />
                  <Flag label="Site marked" on={checklist.siteMarked} />
                  <Flag label="Blood arranged" on={checklist.bloodArranged} />
                  <Flag label="Investigations" on={checklist.investigationsReviewed} />
                  <Flag label="PAC done" on={checklist.pacDone} />
                </div>
              ) : (
                <p className="text-muted-foreground text-[11px]">
                  No checklist yet. Consent and the pre-anaesthetic check must both be recorded
                  before the case can be started.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Operation note</CardTitle>
            </CardHeader>
            <CardContent>
              {surgery.intraOp ? (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <Field label="Performed" value={surgery.intraOp.procedurePerformed} />
                  <Field label="Findings" value={surgery.intraOp.findings ?? "—"} />
                  <Field
                    label="Blood loss"
                    value={surgery.intraOp.bloodLossMl !== null ? `${surgery.intraOp.bloodLossMl} mL` : "—"}
                  />
                  <Field
                    label="Urine"
                    value={surgery.intraOp.urineOutputMl !== null ? `${surgery.intraOp.urineOutputMl} mL` : "—"}
                  />
                  <Field label="Specimens" value={surgery.intraOp.specimens ?? "—"} />
                  <Field label="Drains" value={surgery.intraOp.drains ?? "—"} />
                  <Field label="Implants" value={surgery.intraOp.implants ?? "—"} />
                  <Field
                    label="Counts"
                    value={surgery.intraOp.countsCorrect ? "correct" : "not reconciled"}
                  />
                  <Field label="Complications" value={surgery.intraOp.complications ?? "none recorded"} />
                  <Field label="Recorded by" value={surgery.intraOp.recordedBy?.name ?? "—"} />
                </div>
              ) : canManage && surgery.status === "IN_PROGRESS" ? (
                <IntraOpForm caseId={surgery.id} />
              ) : (
                <p className="text-muted-foreground text-[11px]">
                  {completed
                    ? "The case was completed without an operation note."
                    : "The operation note is written while the patient is in theatre."}
                </p>
              )}
            </CardContent>
          </Card>

          {canManage && (surgery.status === "COMPLETED" || surgery.intraOp) ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Recovery record</CardTitle>
              </CardHeader>
              <CardContent>
                {surgery.postOp ? (
                  <p className="text-muted-foreground text-[11px]">
                    Recovery documented — destination{" "}
                    {surgery.postOp.destination.toLowerCase()}.
                  </p>
                ) : (
                  <PostOpForm caseId={surgery.id} nurses={staff.nurses} />
                )}
              </CardContent>
            </Card>
          ) : null}

          {!canSchedule ? null : (
            <p className="text-muted-foreground text-[10px]">
              Rescheduling and cancellation live with the theatre desk.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={`whitespace-pre-wrap ${mono ? "font-mono text-[11px]" : ""}`}>{value}</p>
    </div>
  )
}

function Flag({ label, on }: { label: string; on: boolean }) {
  return (
    <p className={on ? "" : "text-destructive"}>
      {on ? "✓" : "✗"} {label}
    </p>
  )
}

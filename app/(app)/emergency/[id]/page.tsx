import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import {
  Activity,
  BedDouble,
  ClipboardList,
  FileText,
  FlaskConical,
  IdCard,
  Siren,
  Stethoscope,
  TriangleAlert,
  UserRound,
} from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DispositionBadge,
  ErStatusBadge,
  EwsBadge,
  TriageBadge,
} from "@/components/criticalcare/status-badges"
import {
  ErTreatmentButtons,
  TriageDialog,
} from "@/components/emergency/er-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { getErVisit, listErBays } from "@/lib/queries/emergency"
import { listLiveAdmissions } from "@/lib/queries/nursing"
import { calculateAge, formatDateTime, formatRelative } from "@/lib/format"
import {
  TRIAGE_LABELS,
  TRIAGE_TARGET_MINUTES,
  earlyWarningScore,
  minutesBeyondTarget,
  triageRank,
} from "@/lib/criticalcare/rules"
import { cn } from "@/lib/utils"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Emergency attendance" }
export const dynamic = "force-dynamic"

export default async function ErVisitPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const context = await requirePermission("emergency:read", {
    nextPath: "/emergency",
  })
  const { id } = await params

  const [visit, bays, admissions] = await Promise.all([
    getErVisit(context, id),
    listErBays(context),
    listLiveAdmissions(context),
  ])
  if (!visit) notFound()

  const patientAdmissions = admissions.filter(
    (admission) => admission.patient.id === visit.patient.id
  )
  const canTriage = context.permissions.includes("emergency:triage")
  const age = calculateAge(visit.patient.dateOfBirth)
  const vitals = visit.encounter?.vitals ?? []
  const latest = vitals[0]
  const ews = latest
    ? earlyWarningScore({
        respRate: latest.respRate,
        spo2: latest.spo2,
        systolic: latest.systolic,
        pulse: latest.pulse,
        temperatureC:
          latest.temperatureC === null ? null : Number(latest.temperatureC),
      })
    : null
  const beyond = minutesBeyondTarget(
    visit.triageLevel,
    visit.arrivalAt,
    new Date()
  )
  const target = visit.triageLevel
    ? TRIAGE_TARGET_MINUTES[
        visit.triageLevel as keyof typeof TRIAGE_TARGET_MINUTES
      ]
    : null
  const closed =
    visit.status === "DISPOSED" || visit.status === "LEFT_WITHOUT_BEING_SEEN"

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${visit.patient.firstName} ${visit.patient.lastName}`}
        description={`${visit.erNo} · arrived ${formatRelative(visit.arrivalAt)} · ${visit.chiefComplaint}`}
        icon={Siren}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Emergency", href: "/emergency" },
          { label: visit.erNo },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href={`/patients/${visit.patient.id}`}>
                <UserRound /> Patient
              </Link>
            </Button>
            {visit.encounter ? (
              <Button asChild size="sm" variant="ghost">
                <Link href={`/encounters/${visit.encounter.id}`}>
                  <FileText /> Chart
                </Link>
              </Button>
            ) : null}
            {canTriage && !closed ? (
              <TriageDialog
                visitId={visit.id}
                bays={bays}
                trigger={
                  <Button size="sm" variant="outline">
                    <Stethoscope /> {visit.triageLevel ? "Re-triage" : "Triage"}
                  </Button>
                }
              />
            ) : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <TriageBadge level={visit.triageLevel} withLabel />
        <ErStatusBadge status={visit.status} />
        {visit.disposition ? (
          <DispositionBadge disposition={visit.disposition} />
        ) : null}
        {visit.isMlc ? (
          <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
            MLC {visit.mlcNumber ? `· ${visit.mlcNumber}` : ""}
          </span>
        ) : null}
        {ews ? <EwsBadge score={ews.score} band={ews.band} /> : null}
        {beyond !== null && beyond > 0 ? (
          <span className="flex items-center gap-1 text-[11px] text-destructive">
            <TriangleAlert className="size-3" /> {beyond} min beyond the{" "}
            {target} min target
          </span>
        ) : null}
        {canTriage && !closed ? (
          <span className="ml-auto">
            <ErTreatmentButtons
              visitId={visit.id}
              status={visit.status}
              admissions={patientAdmissions.map((admission) => ({
                id: admission.id,
                admissionNo: admission.admissionNo,
              }))}
            />
          </span>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Triage</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-xs sm:grid-cols-3">
              <Field
                label="Level"
                value={
                  visit.triageLevel
                    ? TRIAGE_LABELS[
                        visit.triageLevel as keyof typeof TRIAGE_LABELS
                      ]
                    : "Not yet triaged"
                }
              />
              <Field
                label="Triaged at"
                value={visit.triagedAt ? formatDateTime(visit.triagedAt) : "—"}
              />
              <Field label="By" value={visit.triagedBy?.name ?? "—"} />
              <Field
                label="Arrival"
                value={visit.arrivalMode.replace(/_/g, " ").toLowerCase()}
              />
              <Field
                label="Bay"
                value={
                  visit.bay
                    ? `${visit.bay.ward.name} · ${visit.bay.code}`
                    : "Unassigned"
                }
              />
              <Field
                label="Attending"
                value={visit.attending?.name ?? "Unassigned"}
              />
              {visit.triageNote ? (
                <div className="sm:col-span-3">
                  <p className="text-xs text-muted-foreground">Note</p>
                  <p className="whitespace-pre-wrap">{visit.triageNote}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm">Vitals</CardTitle>
              <span className="text-[11px] text-muted-foreground">
                most recent {vitals.length} readings
              </span>
            </CardHeader>
            <CardContent className="p-0">
              {vitals.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  No vitals recorded. Triage records the first set.
                </p>
              ) : (
                <DataGrid
                  bare
                  columns={[
                    { id: "taken", header: "Taken" },
                    { id: "rr", header: "RR", align: "right" },
                    { id: "spo", header: "SpO₂", align: "right" },
                    { id: "pulse", header: "Pulse", align: "right" },
                    { id: "bp", header: "BP", align: "right" },
                    { id: "temp", header: "Temp", align: "right" },
                    { id: "ews", header: "EWS", align: "right" },
                  ]}
                  rows={vitals.map((row) => {
                    const score = earlyWarningScore({
                      respRate: row.respRate,
                      spo2: row.spo2,
                      systolic: row.systolic,
                      pulse: row.pulse,
                      temperatureC:
                        row.temperatureC === null
                          ? null
                          : Number(row.temperatureC),
                    })
                    return {
                      id: String(row.id),
                      className: "border-t",
                      cells: {
                        taken: <>{formatRelative(row.recordedAt)}</>,
                        rr: <>{row.respRate ?? "—"}</>,
                        spo: <>{row.spo2 ?? "—"}</>,
                        pulse: <>{row.pulse ?? "—"}</>,
                        bp: (
                          <>
                            {row.systolic ?? "—"}/{row.diastolic ?? "—"}
                          </>
                        ),
                        temp: (
                          <>
                            {row.temperatureC === null
                              ? "—"
                              : Number(row.temperatureC)}
                          </>
                        ),
                        ews: (
                          <>
                            <EwsBadge score={score.score} band={score.band} />
                          </>
                        ),
                      },
                    }
                  })}
                />
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Notes</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {(visit.encounter?.notes ?? []).length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    No clinical notes yet — write one from the chart.
                  </p>
                ) : (
                  visit.encounter?.notes.map((note) => (
                    <div
                      key={note.id}
                      className="flex items-center justify-between text-[11px]"
                    >
                      <span>{note.type.toLowerCase()}</span>
                      <span className="text-muted-foreground">
                        {note.status.toLowerCase()} ·{" "}
                        {formatRelative(note.createdAt)}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Orders</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {(visit.encounter?.orders ?? []).length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    Nothing ordered yet — labs and imaging are raised from the
                    chart.
                  </p>
                ) : (
                  visit.encounter?.orders.map((order) => (
                    <div key={order.id} className="space-y-0.5 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="truncate">{order.summary}</span>
                        <span className="text-muted-foreground">
                          {order.status.toLowerCase()}
                        </span>
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        {order.type.toLowerCase()}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex items-center gap-1.5">
                <IdCard className="size-3.5 text-muted-foreground" />
                <span className="font-mono">{visit.patient.mrn}</span>
              </div>
              <p>
                {age !== null ? `${age} y` : "age unknown"} ·{" "}
                {visit.patient.gender.toLowerCase()}
              </p>
              {visit.patient.phone ? (
                <p className="text-muted-foreground">{visit.patient.phone}</p>
              ) : null}
              <Button asChild size="xs" variant="outline" className="w-full">
                <Link href={`/patients/${visit.patient.id}`}>
                  <UserRound /> Open patient 360
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Journey</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-[11px]">
              <Timeline
                items={[
                  {
                    label: "Arrived",
                    at: visit.arrivalAt,
                    detail: visit.arrivalMode.toLowerCase(),
                  },
                  ...(visit.triagedAt
                    ? [
                        {
                          label: "Triaged",
                          at: visit.triagedAt,
                          detail: visit.triageLevel
                            ? (TRIAGE_LABELS[
                                visit.triageLevel as keyof typeof TRIAGE_LABELS
                              ] ?? "")
                            : "",
                        },
                      ]
                    : []),
                  ...(visit.disposedAt
                    ? [
                        {
                          label: visit.disposition?.toLowerCase() ?? "closed",
                          at: visit.disposedAt,
                          detail: visit.disposedBy?.name ?? "",
                        },
                      ]
                    : []),
                ]}
              />
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Priority rank</span>
                <span>{triageRank(visit.triageLevel)} / 5</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Where next</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {visit.admission ? (
                <Button
                  asChild
                  size="xs"
                  variant="outline"
                  className="w-full justify-start"
                >
                  <Link href={`/ipd/${visit.admission.id}`}>
                    <BedDouble /> Admission {visit.admission.admissionNo}
                  </Link>
                </Button>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  No admission linked to this attendance.
                </p>
              )}
              {visit.encounter ? (
                <>
                  <Button
                    asChild
                    size="xs"
                    variant="ghost"
                    className="w-full justify-start"
                  >
                    <Link href={`/lab?encounterId=${visit.encounter.id}`}>
                      <FlaskConical /> Laboratory
                    </Link>
                  </Button>
                  <Button
                    asChild
                    size="xs"
                    variant="ghost"
                    className="w-full justify-start"
                  >
                    <Link href={`/encounters/${visit.encounter.id}`}>
                      <ClipboardList /> Clinical chart
                    </Link>
                  </Button>
                </>
              ) : null}
              <Button
                asChild
                size="xs"
                variant="ghost"
                className="w-full justify-start"
              >
                <Link href={`/billing?q=${visit.patient.mrn}`}>
                  <Activity /> Billing for this visit
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xs">{value}</p>
    </div>
  )
}

function Timeline({
  items,
}: {
  items: { label: string; at: Date; detail: string }[]
}) {
  return (
    <ol className="space-y-2">
      {items.map((item, index) => (
        <li key={`${item.label}-${index}`} className="flex gap-2">
          <span
            className={cn(
              "mt-1 size-1.5 shrink-0 rounded-full",
              index === items.length - 1
                ? "bg-primary"
                : "bg-muted-foreground/40"
            )}
          />
          <div className="min-w-0">
            <p className="capitalize">{item.label}</p>
            <p className="text-[10px] text-muted-foreground">
              {formatDateTime(item.at)}
              {item.detail ? ` · ${item.detail}` : ""}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}

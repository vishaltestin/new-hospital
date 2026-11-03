import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Activity, BedDouble, FileText, HeartPulse, LogOut, TriangleAlert, Wind } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { CareLevelBadge, EwsBadge } from "@/components/criticalcare/status-badges"
import { ChartObservationDialog, EndCriticalCareButton } from "@/components/icu/icu-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { getCriticalCareStay } from "@/lib/queries/icu"
import { calculateAge, formatDateTime, formatRelative } from "@/lib/format"
import { hoursSince } from "@/lib/criticalcare/rules"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Critical-care stay" }
export const dynamic = "force-dynamic"

export default async function CriticalCareStayPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const context = await requirePermission("icu:read", { nextPath: "/icu" })
  const { id } = await params
  const stay = await getCriticalCareStay(context, id)
  if (!stay) notFound()

  const canManage = context.permissions.includes("icu:manage")
  const open = stay.endedAt === null
  const age = calculateAge(stay.patient.dateOfBirth)
  const observations = stay.observations
  const latest = stay.latest

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${stay.patient.firstName} ${stay.patient.lastName}`}
        description={`${stay.level} stay since ${formatDateTime(stay.startedAt)}${stay.bed ? ` · ${stay.bed.ward.name} · ${stay.bed.code}` : ""}`}
        icon={HeartPulse}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Critical care", href: "/icu" },
          { label: "Stay" },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href={`/patients/${stay.patient.id}`}>Patient</Link>
            </Button>
            {stay.admission ? (
              <Button asChild size="sm" variant="ghost">
                <Link href={`/ipd/${stay.admission.id}`}>
                  <BedDouble /> {stay.admission.admissionNo}
                </Link>
              </Button>
            ) : null}
            {canManage && open ? (
              <>
                <ChartObservationDialog
                  stayId={stay.id}
                  trigger={
                    <Button size="sm">
                      <Activity /> Chart observation
                    </Button>
                  }
                />
                <EndCriticalCareButton
                  stayId={stay.id}
                  trigger={
                    <Button size="sm" variant="outline">
                      <LogOut /> End stay
                    </Button>
                  }
                />
              </>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Stay</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex items-center gap-2">
                <CareLevelBadge level={stay.level} />
                {stay.ventilated ? (
                  <span className="flex items-center gap-1 text-[10px]">
                    <Wind className="size-3" /> ventilated
                  </span>
                ) : null}
                {!open ? (
                  <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[10px]">
                    closed {formatRelative(stay.endedAt!)}
                  </span>
                ) : null}
              </div>
              <Field label="Reason" value={stay.reason} />
              <Field label="Attending" value={stay.attending?.name ?? "Unassigned"} />
              <Field
                label="Bed"
                value={stay.bed ? `${stay.bed.ward.name} · ${stay.bed.code}` : "No bed assigned"}
              />
              <Field
                label="Charge per night"
                value={Number(stay.dailyCharge) === 0 ? "Not set" : `₹${Number(stay.dailyCharge).toLocaleString("en-IN")}`}
              />
              <Field
                label="Duration"
                value={
                  open
                    ? `${hoursSince(stay.startedAt)} h and counting`
                    : `${hoursSince(stay.startedAt, stay.endedAt!)} h`
                }
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Latest</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {latest ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Early warning</span>
                    <EwsBadge score={stay.warning?.score ?? null} band={stay.warning?.band} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">GCS</span>
                    <span className={cn(stay.gcsSeverity === "severe" && "text-destructive font-medium")}>
                      {latest.gcsTotal ?? "—"}
                      {stay.gcsSeverity ? ` · ${stay.gcsSeverity}` : ""}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Ventilation</span>
                    <span className="text-[11px]">
                      {(latest.ventMode ?? "ROOM_AIR").toLowerCase().replace(/_/g, " ")}
                      {latest.fio2 ? ` · FiO₂ ${latest.fio2}%` : ""}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Recorded</span>
                    <span className="text-[11px]">{formatRelative(latest.recordedAt)}</span>
                  </div>
                  {stay.escalate ? (
                    <p className="bg-destructive/10 text-destructive flex items-center gap-1 rounded px-2 py-1 text-[11px]">
                      <TriangleAlert className="size-3" /> Escalate — review this patient now
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="text-muted-foreground text-[11px]">
                  Nothing charted yet. The flowsheet starts with the first set of observations.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              <p className="font-mono text-[11px]">{stay.patient.mrn}</p>
              <p>
                {age !== null ? `${age} y` : "age unknown"} · {stay.patient.gender.toLowerCase()} ·{" "}
                {stay.patient.bloodGroup ?? "blood group unknown"}
              </p>
              {stay.patient.phone ? (
                <p className="text-muted-foreground">{stay.patient.phone}</p>
              ) : null}
              <Button asChild size="xs" variant="outline" className="mt-2 w-full">
                <Link href={`/patients/${stay.patient.id}`}>
                  <FileText /> Patient 360
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm">Flowsheet</CardTitle>
            <span className="text-muted-foreground text-[11px]">
              {observations.length} observation{observations.length === 1 ? "" : "s"}
            </span>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            {observations.length === 0 ? (
              <p className="text-muted-foreground p-6 text-center text-sm">
                No observations yet.
              </p>
            ) : (
              <table className="w-full min-w-[860px] text-[11px]">
                <thead className="bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-1.5 text-left font-medium">Time</th>
                    <th className="px-2 text-right font-medium">Temp</th>
                    <th className="px-2 text-right font-medium">Pulse</th>
                    <th className="px-2 text-right font-medium">RR</th>
                    <th className="px-2 text-right font-medium">BP</th>
                    <th className="px-2 text-right font-medium">SpO₂</th>
                    <th className="px-2 text-right font-medium">CVP</th>
                    <th className="px-2 text-right font-medium">GCS</th>
                    <th className="px-2 text-right font-medium">RASS</th>
                    <th className="px-2 text-right font-medium">Vent</th>
                    <th className="px-2 text-right font-medium">Urine</th>
                    <th className="px-3 text-left font-medium">By</th>
                  </tr>
                </thead>
                <tbody>
                  {observations.map((row) => (
                    <tr key={row.id} className="border-t align-top">
                      <td className="px-3 py-1.5 whitespace-nowrap">
                        {formatDateTime(row.recordedAt)}
                      </td>
                      <td className="px-2 text-right tabular-nums">
                        {row.temperatureC === null ? "—" : Number(row.temperatureC)}
                      </td>
                      <td className="px-2 text-right tabular-nums">{row.pulse ?? "—"}</td>
                      <td className="px-2 text-right tabular-nums">{row.respRate ?? "—"}</td>
                      <td className="px-2 text-right tabular-nums">
                        {row.systolic ?? "—"}/{row.diastolic ?? "—"}
                      </td>
                      <td className="px-2 text-right tabular-nums">{row.spo2 ?? "—"}</td>
                      <td className="px-2 text-right tabular-nums">{row.cvp ?? "—"}</td>
                      <td
                        className={cn(
                          "px-2 text-right tabular-nums",
                          (row.gcsTotal ?? 15) <= 8 && "text-destructive font-medium"
                        )}
                      >
                        {row.gcsTotal ?? "—"}
                      </td>
                      <td className="px-2 text-right tabular-nums">{row.rassScore ?? "—"}</td>
                      <td className="px-2 text-right text-[10px]">
                        {row.ventMode
                          ? `${row.ventMode.toLowerCase()}${row.fio2 ? ` ${row.fio2}%` : ""}${row.peep ? ` / PEEP ${row.peep}` : ""}`
                          : "—"}
                      </td>
                      <td className="px-2 text-right tabular-nums">{row.urineOutputMl ?? "—"}</td>
                      <td className="px-3 py-1.5 text-[10px]">{row.recordedBy?.name ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
          {observations.some((row) => row.notes) ? (
            <CardContent className="border-t pt-3">
              <p className="text-muted-foreground mb-1 text-[10px] uppercase">Notes</p>
              <ul className="space-y-1 text-[11px]">
                {observations
                  .filter((row) => row.notes)
                  .slice(0, 6)
                  .map((row) => (
                    <li key={row.id}>
                      <span className="text-muted-foreground">{formatRelative(row.recordedAt)} — </span>
                      {row.notes}
                    </li>
                  ))}
              </ul>
            </CardContent>
          ) : null}
        </Card>
      </div>
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground text-[10px] uppercase">{label}</p>
      <p className="whitespace-pre-wrap">{value}</p>
    </div>
  )
}

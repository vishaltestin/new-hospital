import type { Metadata } from "next"
import Link from "next/link"
import { ClipboardList, Droplets, Pill, Stethoscope, UserCheck } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { MarStatusBadge, ShiftBadge } from "@/components/criticalcare/status-badges"
import {
  AcknowledgeHandoverButton,
  ChartDoseDialog,
  DeleteIoButton,
  HandoverDialog,
  IntakeOutputDialog,
  ScheduleMarButton,
} from "@/components/nursing/nursing-forms"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getIntakeOutput,
  getMarWorklist,
  listHandovers,
  listLiveAdmissions,
  listNurses,
  listNursingWards,
} from "@/lib/queries/nursing"
import { formatDateTime, formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Nursing station" }
export const dynamic = "force-dynamic"

export default async function NursingPage({
  searchParams,
}: {
  searchParams: Promise<{ admissionId?: string; date?: string; wardId?: string }>
}) {
  const context = await requirePermission("nursing:read", { nextPath: "/nursing" })
  const params = await searchParams

  const [worklist, admissions, wards, nurses, handovers] = await Promise.all([
    getMarWorklist(context, { wardId: params.wardId, withinMinutes: 240 }),
    listLiveAdmissions(context),
    listNursingWards(context),
    listNurses(context),
    listHandovers(context),
  ])

  const admissionId = params.admissionId ?? admissions[0]?.id
  const io = admissionId ? await getIntakeOutput(context, { admissionId, dateISO: params.date }) : null
  const selected = admissions.find((admission) => admission.id === admissionId)

  const canRecord = context.permissions.includes("nursing:record")
  const canHandover = context.permissions.includes("nursing:handover")
  const balance = io?.balance

  return (
    <div className="space-y-4">
      <PageHeader
        title="Nursing station"
        description="The doses due next, the fluid chart for the bed you are looking at, and the handover that the next shift has to sign for."
        icon={Stethoscope}
        breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Nursing" }]}
        actions={
          <>
            {canRecord ? <IntakeOutputDialog admissions={admissions} /> : null}
            {canHandover ? (
              <HandoverDialog
                wards={wards.map((ward) => ({ id: ward.id, name: ward.name }))}
                nurses={nurses}
                defaultWardId={params.wardId}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Doses due (4 h)"
          value={worklist.counts.due}
          icon={Pill}
          hint={`${worklist.counts.controlled} controlled drugs in the run`}
        />
        <StatCard
          label="Overdue"
          value={worklist.counts.overdue}
          icon={ClipboardList}
          hint="scheduled time already passed"
        />
        <StatCard
          label="Given in 24 h"
          value={worklist.counts.given24h}
          icon={Droplets}
          hint={`${worklist.counts.notGiven24h} held, refused or missed`}
        />
        <StatCard
          label="Fluid balance"
          value={balance ? `${balance.balance > 0 ? "+" : ""}${balance.balance} mL` : "—"}
          icon={UserCheck}
          hint={balance ? `${balance.intake} in · ${balance.output} out` : "pick an inpatient"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm">Medication due</CardTitle>
            <span className="text-muted-foreground text-[11px]">
              next four hours, overdue first
            </span>
          </CardHeader>
          <CardContent className="p-0">
            {worklist.rows.length === 0 ? (
              <p className="text-muted-foreground p-6 text-center text-sm">
                Nothing is due. If a patient has no doses at all, build the MAR from their
                admission page.
              </p>
            ) : (
              <div className="divide-y">
                {worklist.rows.map((row) => (
                  <div
                    key={row.id}
                    className={cn(
                      "flex flex-wrap items-center gap-2 px-3 py-2",
                      row.overdue && "bg-destructive/5"
                    )}
                  >
                    <div className="w-16 shrink-0">
                      <p
                        className={cn(
                          "text-[11px] font-medium tabular-nums",
                          row.overdue && "text-destructive"
                        )}
                      >
                        {row.scheduledAt.toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: false,
                        })}
                      </p>
                      <p className="text-muted-foreground text-[9px]">
                        {row.overdue ? `${Math.abs(row.minutesAway)} min late` : `in ${row.minutesAway} min`}
                      </p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium">{row.drugName}</span>
                        {row.prescriptionItem.isControlled ? (
                          <span className="bg-destructive/10 text-destructive rounded px-1 text-[9px]">
                            CD
                          </span>
                        ) : null}
                      </div>
                      <p className="text-muted-foreground truncate text-[10px]">
                        {row.dose ?? "dose not stated"} · {row.route.toLowerCase()} ·{" "}
                        {row.patient.firstName} {row.patient.lastName} ·{" "}
                        {row.admission?.ward?.name ?? "no ward"}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <MarStatusBadge status={row.status} />
                    </div>
                    {canRecord ? (
                      <ChartDoseDialog
                        administrationId={row.id}
                        drugName={row.drugName}
                        dose={row.dose}
                        controlled={row.prescriptionItem.isControlled}
                        nurses={nurses}
                        trigger={
                          <Button size="xs" variant="outline">
                            Chart
                          </Button>
                        }
                      />
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm">Fluid chart</CardTitle>
              <form action="/nursing" className="flex items-center gap-1">
                <input type="hidden" name="admissionId" value={admissionId ?? ""} />
                <input
                  type="date"
                  name="date"
                  defaultValue={params.date ?? ""}
                  className="border-input h-7 rounded border px-1 text-[11px]"
                />
                <Button size="xs" type="submit" variant="ghost">
                  Go
                </Button>
              </form>
            </CardHeader>
            <CardContent className="space-y-2">
              <form action="/nursing" className="flex items-center gap-1">
                <select
                  name="admissionId"
                  defaultValue={admissionId ?? ""}
                  className="border-input h-7 flex-1 rounded border px-1 text-[11px]"
                >
                  {admissions.map((admission) => (
                    <option key={admission.id} value={admission.id}>
                      {admission.patient.firstName} {admission.patient.lastName} ·{" "}
                      {admission.admissionNo}
                    </option>
                  ))}
                </select>
                <Button size="xs" type="submit" variant="outline">
                  Load
                </Button>
              </form>

              {!io ? (
                <p className="text-muted-foreground text-[11px]">No live inpatients to chart.</p>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded border p-1.5">
                      <p className="text-muted-foreground text-[9px] uppercase">In</p>
                      <p className="text-xs font-semibold tabular-nums">{io.balance.intake}</p>
                    </div>
                    <div className="rounded border p-1.5">
                      <p className="text-muted-foreground text-[9px] uppercase">Out</p>
                      <p className="text-xs font-semibold tabular-nums">{io.balance.output}</p>
                    </div>
                    <div className="rounded border p-1.5">
                      <p className="text-muted-foreground text-[9px] uppercase">Net</p>
                      <p
                        className={cn(
                          "text-xs font-semibold tabular-nums",
                          io.balance.balance > 0 ? "text-blue-600 dark:text-blue-400" : "text-orange-600 dark:text-orange-400"
                        )}
                      >
                        {io.balance.balance > 0 ? "+" : ""}
                        {io.balance.balance}
                      </p>
                    </div>
                  </div>

                  <div className="max-h-56 divide-y overflow-y-auto rounded border">
                    {io.rows.length === 0 ? (
                      <p className="text-muted-foreground p-3 text-center text-[11px]">
                        Nothing charted on this day.
                      </p>
                    ) : (
                      io.rows.map((row) => (
                        <div key={row.id} className="flex items-center gap-2 px-2 py-1">
                          <span
                            className={cn(
                              "rounded px-1 text-[9px]",
                              row.type === "INTAKE"
                                ? "bg-blue-500/15 text-blue-700 dark:text-blue-400"
                                : "bg-orange-500/15 text-orange-700 dark:text-orange-400"
                            )}
                          >
                            {row.type === "INTAKE" ? "in" : "out"}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[11px]">{row.category}</span>
                          <span className="text-[11px] tabular-nums">{row.volumeMl} mL</span>
                          <span className="text-muted-foreground hidden text-[9px] sm:inline">
                            {formatRelative(row.recordedAt)}
                          </span>
                          {canRecord ? <DeleteIoButton entryId={row.id} /> : null}
                        </div>
                      ))
                    )}
                  </div>

                  {selected && canRecord ? (
                    <div className="flex items-center justify-between gap-1">
                      <ScheduleMarButton admissionId={selected.id} />
                      <Button asChild size="xs" variant="ghost">
                        <Link href={`/ipd/${selected.id}`}>Open admission</Link>
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Wards</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              {wards.map((ward) => (
                <div key={ward.id} className="flex items-center justify-between text-[11px]">
                  <Link href={`/nursing?wardId=${ward.id}`} className="hover:underline">
                    {ward.name}
                  </Link>
                  <span className="text-muted-foreground">
                    {ward._count.admissions}/{ward._count.beds} beds ·{" "}
                    {ward._count.shiftHandovers} handovers
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm">Handovers</CardTitle>
          <span className="text-muted-foreground text-[11px]">
            {handovers.filter((handover) => handover.status === "DRAFT").length} awaiting
            acknowledgement
          </span>
        </CardHeader>
        <CardContent className="p-0">
          {handovers.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">
              No handovers written yet.
            </p>
          ) : (
            <div className="divide-y">
              {handovers.map((handover) => (
                <div key={handover.id} className="space-y-1 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShiftBadge shift={handover.shift} />
                    <span className="text-xs font-medium">
                      {handover.ward?.name ?? "All wards"}
                    </span>
                    <span className="text-muted-foreground text-[10px]">
                      {handover.fromUser?.name ?? "—"} → {handover.toUser?.name ?? "any nurse"} ·{" "}
                      {formatDateTime(handover.handoverAt)}
                    </span>
                    <span className="ml-auto flex items-center gap-1.5">
                      <span
                        className={cn(
                          "rounded px-1 text-[10px]",
                          handover.status === "ACKNOWLEDGED"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                        )}
                      >
                        {handover.status.toLowerCase()}
                      </span>
                      {canHandover && handover.status === "DRAFT" ? (
                        <AcknowledgeHandoverButton handoverId={handover.id} />
                      ) : null}
                    </span>
                  </div>
                  <p className="text-[11px] whitespace-pre-wrap">{handover.summary}</p>
                  {handover.sickPatients ? (
                    <p className="text-destructive text-[11px]">Sick: {handover.sickPatients}</p>
                  ) : null}
                  {handover.pendingTasks ? (
                    <p className="text-muted-foreground text-[11px]">
                      Pending: {handover.pendingTasks}
                    </p>
                  ) : null}
                  {handover.acknowledgedBy ? (
                    <p className="text-muted-foreground text-[10px]">
                      Acknowledged by {handover.acknowledgedBy.name}
                      {handover.acknowledgedAt ? ` · ${formatRelative(handover.acknowledgedAt)}` : ""}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

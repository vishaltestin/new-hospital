import type { Metadata } from "next"
import Link from "next/link"
import { BedDouble, CheckCheck, Clock, Sparkles } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  HousekeepingActions,
  NewHousekeepingTaskDialog,
  VerifyTaskDialog,
} from "@/components/operations/housekeeping-forms"
import {
  HousekeepingStatusBadge,
  OverduePill,
  PriorityBadge,
} from "@/components/operations/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getBedReadiness,
  getHousekeepingSummary,
  listHousekeepingStaff,
  listHousekeepingTasks,
  listHousekeepingWards,
} from "@/lib/queries/housekeeping"
import { listBedOptions } from "@/lib/queries/inventory"
import { HOUSEKEEPING_TYPE_LABELS } from "@/lib/validation/operations"
import { formatDateTime, formatRelative } from "@/lib/format"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Housekeeping" }
export const dynamic = "force-dynamic"

export default async function HousekeepingPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; wardId?: string }>
}) {
  const context = await requirePermission("housekeeping:read", {
    nextPath: "/housekeeping",
  })
  const params = await searchParams

  const [summary, tasks, readiness, wards, beds, staff] = await Promise.all([
    getHousekeepingSummary(context),
    listHousekeepingTasks(context, {
      status: params.status ?? undefined,
      wardId: params.wardId,
    }),
    getBedReadiness(context),
    listHousekeepingWards(context),
    listBedOptions(context),
    listHousekeepingStaff(context),
  ])

  const canManage = context.can("housekeeping:manage")
  const open = tasks.filter(
    (task) =>
      task.status === "PENDING" ||
      task.status === "IN_PROGRESS" ||
      task.status === "DONE"
  )

  return (
    <div className="space-y-4">
      <PageHeader
        title="Housekeeping"
        description="Rooms come back into service through this board: a discharged bed is cleaned, then verified, then allocatable."
        icon={Sparkles}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Housekeeping" },
        ]}
        actions={
          canManage ? (
            <NewHousekeepingTaskDialog
              wards={wards.map((ward) => ({ id: ward.id, label: ward.name }))}
              beds={beds.map((bed) => ({
                id: bed.id,
                label: bed.label,
                wardId: bed.wardId,
              }))}
              staff={staff.map((person) => ({
                id: person.id,
                label: person.designation
                  ? `${person.name} — ${person.designation}`
                  : person.name,
              }))}
            />
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Open jobs"
          value={summary.pending + summary.inProgress}
          icon={Sparkles}
          hint={`${summary.pending} not started`}
        />
        <StatCard
          label="Past due"
          value={summary.overdue}
          icon={Clock}
          hint="outside their SLA"
        />
        <StatCard
          label="Awaiting sign-off"
          value={summary.awaitingSignOff}
          icon={CheckCheck}
          hint="cleaned, not yet verified"
        />
        <StatCard
          label="Beds waiting"
          value={summary.bedsWaiting}
          icon={BedDouble}
          hint={`${readiness.available} beds ready now`}
        />
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm">Work queue</CardTitle>
          <form className="flex items-center gap-2" action="/housekeeping">
            <select
              name="wardId"
              defaultValue={params.wardId ?? ""}
              className="h-7 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">All wards</option>
              {wards.map((ward) => (
                <option key={ward.id} value={ward.id}>
                  {ward.name}
                </option>
              ))}
            </select>
            <select
              name="status"
              defaultValue={params.status ?? ""}
              className="h-7 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="DONE">Awaiting sign-off</option>
              <option value="VERIFIED">Verified</option>
            </select>
            <Button type="submit" size="xs" variant="outline">
              Filter
            </Button>
          </form>
        </CardHeader>
        <CardContent className="p-0">
          {tasks.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Nothing open. A discharge raises a clean automatically.
            </p>
          ) : (
            <DataGrid
              bare
              columns={[
                { id: "job", header: "Job", wrap: true },
                { id: "location", header: "Location", wrap: true },
                { id: "type", header: "Type" },
                { id: "priority", header: "Priority" },
                { id: "status", header: "Status" },
                { id: "due", header: "Due" },
                { id: "action", header: "Action", align: "right" },
              ]}
              rows={tasks.slice(0, 25).map((task) => ({
                id: String(task.id),
                cells: {
                  job: (
                    <>
                      <p className="font-mono text-xs">{task.taskNo}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {task.requestedBy?.name
                          ? `raised by ${task.requestedBy.name}`
                          : "system"}
                        {task.assignedTo ? ` · ${task.assignedTo.name}` : ""}
                      </p>
                    </>
                  ),
                  location: (
                    <>
                      {task.ward?.name ?? "—"}
                      {task.bed ? ` · ${task.bed.code}` : ""}
                    </>
                  ),
                  type: (
                    <>
                      {HOUSEKEEPING_TYPE_LABELS[
                        task.type as keyof typeof HOUSEKEEPING_TYPE_LABELS
                      ] ?? task.type}
                      <span className="text-muted-foreground">
                        {" "}
                        · {task.slaMinutes} min SLA
                      </span>
                    </>
                  ),
                  priority: (
                    <>
                      <PriorityBadge value={task.priority} />
                    </>
                  ),
                  status: (
                    <>
                      <HousekeepingStatusBadge value={task.status} />
                    </>
                  ),
                  due: (
                    <>
                      <div className="flex items-center gap-1">
                        <span className="text-muted-foreground">
                          {task.dueAt ? formatRelative(task.dueAt) : "—"}
                        </span>
                        <OverduePill overdue={task.overdue} />
                      </div>
                      {task.completedAt ? (
                        <span className="text-muted-foreground">
                          done {formatDateTime(task.completedAt)}
                        </span>
                      ) : null}
                    </>
                  ),
                  action: (
                    <>
                      {canManage &&
                      task.status !== "VERIFIED" &&
                      task.status !== "CANCELLED" ? (
                        <HousekeepingActions
                          taskId={task.id}
                          status={task.status}
                        />
                      ) : null}
                    </>
                  ),
                },
              }))}
            />
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm">Rooms coming back</CardTitle>
            <Button asChild size="xs" variant="ghost">
              <Link href="/ipd/wards">
                <BedDouble /> Ward board
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {readiness.rows.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Every bed is either occupied or ready.
              </p>
            ) : (
              <div className="divide-y">
                {readiness.rows.slice(0, 10).map((bed) => (
                  <div
                    key={bed.id}
                    className="flex items-center justify-between px-4 py-2"
                  >
                    <div>
                      <p className="text-sm">
                        {bed.ward.name} · {bed.code}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {bed.housekeepingTasks[0]
                          ? `${bed.housekeepingTasks[0].taskNo} · ${
                              HOUSEKEEPING_TYPE_LABELS[
                                bed.housekeepingTasks[0]
                                  .type as keyof typeof HOUSEKEEPING_TYPE_LABELS
                              ] ?? bed.housekeepingTasks[0].type
                            }`
                          : "no job open"}
                      </p>
                    </div>
                    {canManage &&
                    bed.housekeepingTasks[0]?.status === "DONE" ? (
                      <VerifyTaskDialog
                        taskId={bed.housekeepingTasks[0].id}
                        taskNo={bed.housekeepingTasks[0].taskNo}
                      />
                    ) : (
                      <HousekeepingStatusBadge
                        value={bed.housekeepingTasks[0]?.status ?? bed.status}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              Still awaiting verification
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {open.filter((task) => task.status === "DONE").length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Nothing is waiting on a supervisor.
              </p>
            ) : (
              <div className="divide-y">
                {open
                  .filter((task) => task.status === "DONE")
                  .map((task) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between px-4 py-2"
                    >
                      <div>
                        <p className="font-mono text-xs">{task.taskNo}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {task.ward?.name ?? "—"}
                          {task.bed ? ` · ${task.bed.code}` : ""}
                          {task.completedBy
                            ? ` · ${task.completedBy.name}`
                            : ""}
                          {task.minutes !== null
                            ? ` · ${task.minutes} min`
                            : ""}
                        </p>
                      </div>
                      {canManage ? (
                        <VerifyTaskDialog
                          taskId={task.id}
                          taskNo={task.taskNo}
                        />
                      ) : null}
                    </div>
                  ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

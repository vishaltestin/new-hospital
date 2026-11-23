import type { Metadata } from "next"
import Link from "next/link"
import { CheckCircle2, ClipboardList, Clock, XCircle } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ApplyLeaveDialog,
  HolidayDialog,
  LeaveDecisionButtons,
  WithdrawLeaveButton,
  LeaveTypeDialog,
} from "@/components/hr/hr-forms"
import {
  LeaveStatusBadge,
  UnpaidLeavePill,
} from "@/components/hr/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getLeaveBalances,
  listEmployeeOptions,
  listHolidays,
  listLeaveRequests,
  listLeaveTypes,
} from "@/lib/queries/hr"
import { formatDate } from "@/lib/format"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Leave desk" }
export const dynamic = "force-dynamic"

export default async function LeavePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const context = await requirePermission("hr:read", { nextPath: "/hr/leave" })
  const params = await searchParams

  const [requests, types, balances, employees, holidays] = await Promise.all([
    listLeaveRequests(context, { status: params.status }),
    listLeaveTypes(context),
    getLeaveBalances(context),
    listEmployeeOptions(context),
    listHolidays(context),
  ])

  const canDecide = context.can("hr:leave")
  const canManage = context.can("hr:manage")
  const pending = requests.filter((request) => request.status === "PENDING")
  const approved = requests.filter((request) => request.status === "APPROVED")
  const rejected = requests.filter((request) => request.status === "REJECTED")

  return (
    <div className="space-y-4">
      <PageHeader
        title="Leave desk"
        description="Applications, balances and the holiday calendar. Weekly offs and holidays never count as leave days."
        icon={ClipboardList}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Staff", href: "/hr" },
          { label: "Leave" },
        ]}
        actions={
          <>
            {canManage ? (
              <>
                <LeaveTypeDialog />
                <HolidayDialog />
              </>
            ) : null}
            <ApplyLeaveDialog
              employees={employees.map((employee) => ({
                id: employee.id,
                label: `${employee.user?.name ?? employee.code} — ${employee.designation}`,
              }))}
              leaveTypes={types.map((type) => ({
                id: type.id,
                label: `${type.name} (${type.annualQuota}/yr${type.isPaid ? "" : ", unpaid"})`,
              }))}
            />
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Awaiting decision"
          value={pending.length}
          icon={Clock}
          hint="Oldest first"
        />
        <StatCard
          label="Approved"
          value={approved.length}
          icon={CheckCircle2}
          hint="This list is the payroll signal"
        />
        <StatCard
          label="Rejected"
          value={rejected.length}
          icon={XCircle}
          hint="With a reason attached"
        />
        <StatCard
          label="Leave types"
          value={types.length}
          icon={ClipboardList}
          hint={`${holidays.length} holidays in the calendar`}
        />
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">Requests</CardTitle>
          <div className="flex gap-1">
            <Button
              asChild
              size="xs"
              variant={params.status ? "ghost" : "outline"}
            >
              <Link href="/hr/leave">All</Link>
            </Button>
            {["PENDING", "APPROVED", "REJECTED"].map((status) => (
              <Button
                key={status}
                asChild
                size="xs"
                variant={params.status === status ? "outline" : "ghost"}
              >
                <Link href={`/hr/leave?status=${status}`}>
                  {status.toLowerCase()}
                </Link>
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="px-0">
          <DataGrid
            bare
            columns={[
              { id: "request", header: "Request", hideBelow: "2xl" },
              { id: "staff", header: "Staff" },
              { id: "type", header: "Type" },
              { id: "dates", header: "Dates" },
              { id: "days", header: "Days", align: "right" },
              { id: "reason", header: "Reason", wrap: true },
              { id: "status", header: "Status" },
              { id: "actions", header: "", align: "right", sortable: false },
            ]}
            rows={requests.map((request) => ({
              id: String(request.id),
              values: { dates: request.fromDate.getTime() },
              cells: {
                request: <>{request.requestNo}</>,
                staff: (
                  <>
                    <p className="text-sm font-medium">
                      {request.employee.user?.name ?? request.employee.code}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {request.employee.department?.name ??
                        request.employee.designation}
                    </p>
                  </>
                ),
                type: (
                  <>
                    {request.leaveType.name}
                    {!request.leaveType.isPaid ? (
                      <span className="ml-1">
                        <UnpaidLeavePill />
                      </span>
                    ) : null}
                  </>
                ),
                dates: (
                  <>
                    {formatDate(request.fromDate)}
                    {request.toDate.getTime() !== request.fromDate.getTime() ? (
                      <span className="block text-xs text-muted-foreground">
                        to {formatDate(request.toDate)}
                      </span>
                    ) : null}
                  </>
                ),
                days: (
                  <>
                    {Number(request.days)}
                    {request.isHalfDay ? " (½)" : ""}
                  </>
                ),
                reason: <>{request.reason}</>,
                status: (
                  <>
                    <LeaveStatusBadge status={request.status} />
                  </>
                ),
                actions: (
                  <>
                    {request.status === "PENDING" ? (
                      <div className="flex items-center justify-end gap-1">
                        {canDecide &&
                        request.employee.userId !== context.userId ? (
                          <LeaveDecisionButtons
                            requestId={request.id}
                            requestNo={request.requestNo}
                          />
                        ) : null}
                        {request.employee.userId === context.userId ||
                        canManage ? (
                          <WithdrawLeaveButton
                            requestId={request.id}
                            requestNo={request.requestNo}
                          />
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {request.decidedBy?.name ?? "—"}
                      </span>
                    )}
                  </>
                ),
              },
            }))}
            emptyState="No leave requests here."
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Balances ({new Date().getFullYear()})
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <DataGrid
              bare
              columns={[
                { id: "staff", header: "Staff" },
                { id: "type", header: "Type" },
                { id: "entitled", header: "Entitled", align: "right" },
                { id: "used", header: "Used", align: "right" },
                { id: "available", header: "Available", align: "right" },
              ]}
              rows={balances.map((balance) => ({
                id: String(balance.id),
                cells: {
                  staff: (
                    <>{balance.employee.user?.name ?? balance.employee.code}</>
                  ),
                  type: <>{balance.leaveType.name}</>,
                  entitled: (
                    <>
                      {Number(balance.entitled) +
                        Number(balance.carriedForward)}
                    </>
                  ),
                  used: <>{Number(balance.used)}</>,
                  available: <>{balance.available}</>,
                },
              }))}
              emptyState="No balances opened yet."
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Holiday calendar</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {holidays.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No holidays configured for this year.
              </p>
            ) : (
              holidays.map((holiday) => (
                <div
                  key={holiday.id}
                  className="flex items-center justify-between text-sm"
                >
                  <span>{holiday.name}</span>
                  <span className="text-muted-foreground">
                    {formatDate(holiday.date)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

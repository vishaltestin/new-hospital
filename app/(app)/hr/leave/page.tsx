import type { Metadata } from "next"
import Link from "next/link"
import { CheckCircle2, ClipboardList, Clock, XCircle } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  ApplyLeaveDialog,
  HolidayDialog,
  LeaveDecisionButtons,
  LeaveTypeDialog,
} from "@/components/hr/hr-forms"
import { LeaveStatusBadge, UnpaidLeavePill } from "@/components/hr/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getLeaveBalances,
  listEmployeeOptions,
  listHolidays,
  listLeaveRequests,
  listLeaveTypes,
} from "@/lib/queries/hr"
import { formatDate } from "@/lib/format"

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
        <StatCard label="Awaiting decision" value={pending.length} icon={Clock} hint="Oldest first" />
        <StatCard label="Approved" value={approved.length} icon={CheckCircle2} hint="This list is the payroll signal" />
        <StatCard label="Rejected" value={rejected.length} icon={XCircle} hint="With a reason attached" />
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
            <Button asChild size="xs" variant={params.status ? "ghost" : "outline"}>
              <Link href="/hr/leave">All</Link>
            </Button>
            {["PENDING", "APPROVED", "REJECTED"].map((status) => (
              <Button
                key={status}
                asChild
                size="xs"
                variant={params.status === status ? "outline" : "ghost"}
              >
                <Link href={`/hr/leave?status=${status}`}>{status.toLowerCase()}</Link>
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Request</TableHead>
                <TableHead>Staff</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead className="text-right">Days</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Status</TableHead>
                {canDecide ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canDecide ? 9 : 8} className="py-10 text-center text-sm text-muted-foreground">
                    No leave requests here.
                  </TableCell>
                </TableRow>
              ) : (
                requests.map((request) => (
                  <TableRow key={request.id}>
                    <TableCell className="font-mono text-xs">{request.requestNo}</TableCell>
                    <TableCell>
                      <p className="text-sm font-medium">
                        {request.employee.user?.name ?? request.employee.code}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {request.employee.department?.name ?? request.employee.designation}
                      </p>
                    </TableCell>
                    <TableCell className="text-sm">
                      {request.leaveType.name}
                      {!request.leaveType.isPaid ? (
                        <span className="ml-1">
                          <UnpaidLeavePill />
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-sm">{formatDate(request.fromDate)}</TableCell>
                    <TableCell className="text-sm">{formatDate(request.toDate)}</TableCell>
                    <TableCell className="text-right text-sm">
                      {Number(request.days)}
                      {request.isHalfDay ? " (½)" : ""}
                    </TableCell>
                    <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground">
                      {request.reason}
                    </TableCell>
                    <TableCell>
                      <LeaveStatusBadge status={request.status} />
                    </TableCell>
                    {canDecide ? (
                      <TableCell className="text-right">
                        {request.status === "PENDING" ? (
                          <LeaveDecisionButtons
                            requestId={request.id}
                            requestNo={request.requestNo}
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {request.decidedBy?.name ?? "—"}
                          </span>
                        )}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Balances ({new Date().getFullYear()})</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Staff</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Entitled</TableHead>
                  <TableHead className="text-right">Used</TableHead>
                  <TableHead className="text-right">Available</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {balances.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                      No balances opened yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  balances.map((balance) => (
                    <TableRow key={balance.id}>
                      <TableCell className="text-sm">
                        {balance.employee.user?.name ?? balance.employee.code}
                      </TableCell>
                      <TableCell className="text-sm">{balance.leaveType.name}</TableCell>
                      <TableCell className="text-right text-sm">
                        {Number(balance.entitled) + Number(balance.carriedForward)}
                      </TableCell>
                      <TableCell className="text-right text-sm">{Number(balance.used)}</TableCell>
                      <TableCell className="text-right text-sm font-medium">
                        {balance.available}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Holiday calendar</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {holidays.length === 0 ? (
              <p className="text-sm text-muted-foreground">No holidays configured for this year.</p>
            ) : (
              holidays.map((holiday) => (
                <div key={holiday.id} className="flex items-center justify-between text-sm">
                  <span>{holiday.name}</span>
                  <span className="text-muted-foreground">{formatDate(holiday.date)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

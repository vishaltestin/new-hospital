import { CalendarOff, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ApplyLeaveDialog, WithdrawLeaveButton } from "@/components/hr/hr-forms"
import { LeaveStatusBadge } from "@/components/hr/status-badges"
import { prisma } from "@/lib/prisma"
import { getLeaveBalances, listLeaveTypes } from "@/lib/queries/hr"
import type { SessionContext } from "@/lib/auth/session"
import { formatDate } from "@/lib/format"

/**
 * Self-service leave for anyone with a staff record — no HR permission needed.
 * The leave desk (/hr/leave) stays the HR view of everyone's requests.
 */
export async function MyLeaveCard({ context }: { context: SessionContext }) {
  const me = await prisma.employeeProfile.findFirst({
    where: { userId: context.userId, facilityId: context.facilityId ?? "" },
    select: { id: true, code: true, designation: true },
  })
  if (!me) return null

  const [requests, types, balances] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { employeeId: me.id },
      orderBy: { fromDate: "desc" },
      take: 8,
      select: {
        id: true,
        requestNo: true,
        fromDate: true,
        toDate: true,
        days: true,
        status: true,
        leaveType: { select: { name: true } },
      },
    }),
    listLeaveTypes(context),
    getLeaveBalances(context, me.id),
  ])

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-2">
        <div>
          <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
            <CalendarOff className="size-3.5" /> My leave
          </CardTitle>
          <p className="text-muted-foreground mt-1 text-xs">
            Apply, track and withdraw your own requests. A request can be withdrawn until it is
            decided.
          </p>
        </div>
        <ApplyLeaveDialog
          employees={[{ id: me.id, label: `${me.code} — ${me.designation}` }]}
          defaultEmployeeId={me.id}
          leaveTypes={types
            .filter((type) => type.isActive)
            .map((type) => ({
              id: type.id,
              label: `${type.name} (${type.annualQuota}/yr${type.isPaid ? "" : ", unpaid"})`,
            }))}
          trigger={
            <Button size="sm" variant="outline">
              <Plus /> Apply for leave
            </Button>
          }
        />
      </CardHeader>
      <CardContent className="space-y-3">
        {balances.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {balances.map((balance) => (
              <div key={balance.id} className="rounded-md border px-2.5 py-1.5 text-xs">
                <span className="text-muted-foreground">{balance.leaveType.name}</span>{" "}
                <span className="font-medium tabular-nums">{balance.available}</span>
                <span className="text-muted-foreground"> left</span>
              </div>
            ))}
          </div>
        ) : null}
        {requests.length === 0 ? (
          <p className="text-muted-foreground text-sm">No leave requests yet.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="font-mono text-xs">{request.requestNo}</span>
                <span>{request.leaveType.name}</span>
                <span className="text-muted-foreground text-xs">
                  {formatDate(request.fromDate)}
                  {request.toDate.getTime() !== request.fromDate.getTime()
                    ? ` – ${formatDate(request.toDate)}`
                    : ""}{" "}
                  · {Number(request.days)} day{Number(request.days) === 1 ? "" : "s"}
                </span>
                <span className="ml-auto flex items-center gap-1.5">
                  <LeaveStatusBadge status={request.status} />
                  {request.status === "PENDING" ? (
                    <WithdrawLeaveButton requestId={request.id} requestNo={request.requestNo} />
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

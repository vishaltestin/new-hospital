import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Banknote, Receipt, Users, Wallet } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PayrollActions } from "@/components/hr/hr-forms"
import {
  LopPill,
  PayrollStatusBadge,
  PayslipStatusBadge,
} from "@/components/hr/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { getPayrollRun } from "@/lib/queries/hr"
import { formatCurrency, formatDateTime, titleCase } from "@/lib/format"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Payroll run" }
export const dynamic = "force-dynamic"

export default async function PayrollRunPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const context = await requirePermission("payroll:read", {
    nextPath: "/payroll",
  })
  const { id } = await params

  const run = await getPayrollRun(context, id)
  if (!run) notFound()

  const canDecide =
    context.can("payroll:approve") || context.can("payroll:process")
  const monthLabel = run.periodStart.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })

  const employerCost =
    Number(run.totalNet) +
    Number(run.totalDeductions) +
    Number(run.totalEmployerPf)

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${run.runNo} — ${monthLabel}`}
        description={`${run.workingDays} days in the month · ${run.employeeCount} payslip(s) · net ${formatCurrency(Number(run.totalNet))}`}
        icon={Banknote}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Payroll", href: "/payroll" },
          { label: run.runNo },
        ]}
        actions={
          canDecide ? (
            <PayrollActions runId={run.id} status={run.status} />
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <PayrollStatusBadge status={run.status} />
        {run.processedAt ? (
          <span className="text-xs text-muted-foreground">
            computed {formatDateTime(run.processedAt)}
            {run.processedBy ? ` by ${run.processedBy.name}` : ""}
          </span>
        ) : null}
        {run.approvedAt ? (
          <span className="text-xs text-muted-foreground">
            approved {formatDateTime(run.approvedAt)}
            {run.approvedBy ? ` by ${run.approvedBy.name}` : ""}
          </span>
        ) : null}
        {run.paidAt ? (
          <span className="text-xs text-muted-foreground">
            paid {formatDateTime(run.paidAt)}
          </span>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Gross earnings"
          value={formatCurrency(Number(run.totalGross))}
          icon={Receipt}
          hint="Prorated for loss of pay"
        />
        <StatCard
          label="Deductions"
          value={formatCurrency(Number(run.totalDeductions))}
          icon={Wallet}
          hint="PF, ESI, PT, TDS and recoveries"
        />
        <StatCard
          label="Net payable"
          value={formatCurrency(Number(run.totalNet))}
          icon={Banknote}
          hint={`${run.totals.totalLopDays} LOP day(s) across the month`}
        />
        <StatCard
          label="Employer cost"
          value={formatCurrency(employerCost)}
          icon={Users}
          hint={`Includes ${formatCurrency(Number(run.totalEmployerPf))} employer PF`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payslips</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <DataGrid
            bare
            columns={[
              { id: "payslip", header: "Payslip" },
              { id: "staff", header: "Staff" },
              { id: "paid_days", header: "Paid days", align: "right" },
              { id: "lop", header: "LOP", align: "right" },
              {
                id: "present",
                header: "Present",
                align: "right",
                hideBelow: "2xl",
              },
              {
                id: "leave",
                header: "Leave",
                align: "right",
                hideBelow: "2xl",
              },
              { id: "ot", header: "OT", align: "right", hideBelow: "2xl" },
              { id: "gross", header: "Gross", align: "right" },
              { id: "deductions", header: "Deductions", align: "right" },
              { id: "net", header: "Net", align: "right" },
              { id: "status", header: "Status" },
            ]}
            rows={run.payslips.map((payslip) => ({
              id: String(payslip.id),
              cells: {
                payslip: <>{payslip.payslipNo}</>,
                staff: (
                  <>
                    <Link
                      href={`/hr/${payslip.employee.id}`}
                      className="text-sm font-medium hover:underline"
                    >
                      {payslip.employee.user?.name ?? payslip.employee.code}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {payslip.employee.code} ·{" "}
                      {payslip.employee.department?.name ?? "—"}
                    </p>
                  </>
                ),
                paid_days: <>{Number(payslip.daysPaid)}</>,
                lop: (
                  <>
                    {Number(payslip.daysLop) > 0 ? (
                      <LopPill days={Number(payslip.daysLop)} />
                    ) : (
                      "—"
                    )}
                  </>
                ),
                present: <>{Number(payslip.presentDays)}</>,
                leave: <>{Number(payslip.leaveDays)}</>,
                ot: (
                  <>
                    {payslip.overtimeMinutes > 0
                      ? `${Math.round(payslip.overtimeMinutes / 6) / 10} h`
                      : "—"}
                  </>
                ),
                gross: <>{formatCurrency(Number(payslip.grossEarnings))}</>,
                deductions: (
                  <>{formatCurrency(Number(payslip.totalDeductions))}</>
                ),
                net: <>{formatCurrency(Number(payslip.netPay))}</>,
                status: (
                  <>
                    <PayslipStatusBadge status={payslip.status} />
                  </>
                ),
              },
            }))}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payslip detail</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {run.payslips.map((payslip) => (
            <div key={payslip.id} className="rounded-lg border">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
                <div>
                  <p className="text-sm font-medium">
                    {payslip.employee.user?.name ?? payslip.employee.code}
                    <span className="ml-2 font-mono text-xs text-muted-foreground">
                      {payslip.payslipNo}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {payslip.employee.designation} · {Number(payslip.daysPaid)}{" "}
                    of {payslip.daysInMonth} paid days
                  </p>
                </div>
                <p className="text-sm font-semibold">
                  Net {formatCurrency(Number(payslip.netPay))}
                </p>
              </div>
              <div className="grid gap-x-6 gap-y-1 px-3 py-2 sm:grid-cols-2">
                {payslip.lines.map((line) => (
                  <div
                    key={line.id}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-muted-foreground">
                      {line.name}
                      <span className="ml-1 font-mono text-[10px]">
                        {line.kind === "DEDUCTION"
                          ? "−"
                          : line.kind === "EMPLOYER"
                            ? "⊕"
                            : "+"}
                      </span>
                    </span>
                    <span
                      className={
                        line.kind === "DEDUCTION"
                          ? "font-medium text-destructive"
                          : line.kind === "EMPLOYER"
                            ? "text-muted-foreground"
                            : "font-medium"
                      }
                    >
                      {formatCurrency(Number(line.amount))}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
                <span>
                  Gross {formatCurrency(Number(payslip.grossEarnings))} ·
                  deductions {formatCurrency(Number(payslip.totalDeductions))} ·
                  employer PF {formatCurrency(Number(payslip.employerPf))}
                </span>
                <span>{titleCase(payslip.status)}</span>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

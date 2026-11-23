import type { Metadata } from "next"
import Link from "next/link"
import { Banknote, Receipt, TrendingUp, Users } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { RunPayrollDialog } from "@/components/hr/hr-forms"
import { PayrollStatusBadge } from "@/components/hr/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { getPayrollSummary, listPayrollRuns } from "@/lib/queries/hr"
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Payroll" }
export const dynamic = "force-dynamic"

export default async function PayrollPage() {
  const context = await requirePermission("payroll:read", {
    nextPath: "/payroll",
  })

  const [runs, summary] = await Promise.all([
    listPayrollRuns(context),
    getPayrollSummary(context),
  ])
  const canProcess = context.can("payroll:process")

  const monthLabel = (date: Date) =>
    date.toLocaleDateString("en-IN", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    })

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payroll"
        description="A month is computed, approved, then paid — in that order, and never recomputed after approval."
        icon={Banknote}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Payroll" },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/hr">Staff register</Link>
            </Button>
            {canProcess ? <RunPayrollDialog /> : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Latest run"
          value={
            summary.latest ? monthLabel(summary.latest.periodStart) : "None yet"
          }
          icon={Receipt}
          hint={
            summary.latest
              ? `${summary.latest.runNo} · ${summary.latest.employeeCount} staff`
              : "Compute a month to start"
          }
        />
        <StatCard
          label="Latest net payable"
          value={formatCurrency(Number(summary.latest?.totalNet ?? 0))}
          icon={Banknote}
          hint={summary.latest ? summary.latest.status.toLowerCase() : "—"}
        />
        <StatCard
          label="Paid in the last 6 runs"
          value={formatCurrency(summary.yearToDateNet)}
          icon={TrendingUp}
          hint={`${summary.runs} run(s) on record`}
        />
        <StatCard
          label="Staff on payroll"
          value={summary.latest?.employeeCount ?? 0}
          icon={Users}
          hint="Employees with a structure in the latest run"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payroll runs</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <DataGrid
            bare
            columns={[
              { id: "run", header: "Run" },
              { id: "month", header: "Month" },
              { id: "staff", header: "Staff", align: "right" },
              { id: "gross", header: "Gross", align: "right" },
              { id: "deductions", header: "Deductions", align: "right" },
              { id: "net", header: "Net", align: "right" },
              {
                id: "employer_pf",
                header: "Employer PF",
                align: "right",
                hideBelow: "2xl",
              },
              { id: "status", header: "Status" },
              { id: "computed", header: "Computed" },
            ]}
            rows={runs.map((run) => ({
              id: String(run.id),
              cells: {
                run: (
                  <>
                    <Link
                      href={`/payroll/${run.id}`}
                      className="hover:underline"
                    >
                      {run.runNo}
                    </Link>
                  </>
                ),
                month: <>{monthLabel(run.periodStart)}</>,
                staff: <>{run.employeeCount}</>,
                gross: <>{formatCurrency(Number(run.totalGross))}</>,
                deductions: <>{formatCurrency(Number(run.totalDeductions))}</>,
                net: <>{formatCurrency(Number(run.totalNet))}</>,
                employer_pf: <>{formatCurrency(Number(run.totalEmployerPf))}</>,
                status: (
                  <>
                    <PayrollStatusBadge status={run.status} />
                  </>
                ),
                computed: (
                  <>
                    {run.processedAt ? formatDateTime(run.processedAt) : "—"}
                    {run.approvedAt ? (
                      <p>approved {formatDate(run.approvedAt)}</p>
                    ) : null}
                  </>
                ),
              },
            }))}
            emptyState="No payroll has been run yet."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">How a month is computed</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Step
            title="1 · Days"
            body="Payable days are the month minus loss of pay. An unmarked day is paid; only an absence reduces it."
          />
          <Step
            title="2 · Earnings"
            body="Every earning line on the structure is prorated by payable days, overtime added at 1.5× the basic hourly rate."
          />
          <Step
            title="3 · Statutory"
            body="PF 12% of basic (₹15,000 ceiling), ESI 0.75% under ₹21,000, Delhi PT, and new-regime TDS — all computed, never typed."
          />
          <Step
            title="4 · Freeze"
            body="Approval finalises every payslip; after that the run refuses recomputation and only payment moves it."
          />
        </CardContent>
      </Card>
    </div>
  )
}

function Step({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs font-semibold text-muted-foreground">{title}</p>
      <p className="mt-1 text-sm">{body}</p>
    </div>
  )
}

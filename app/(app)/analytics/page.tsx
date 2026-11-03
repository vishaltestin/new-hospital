import type { Metadata } from "next"
import Link from "next/link"
import { Activity, BarChart3, BedDouble, Receipt, TrendingUp, Users } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Gauge,
  OccupancyBars,
  OpdFootfall,
  PayerMix,
  PayrollTrend,
  RevenueByDepartment,
  RevenueTrend,
  StockValueChart,
} from "@/components/analytics/charts"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getKpiCards,
  getOpdSeries,
  getPayerMix,
  getPayrollSeries,
  getRevenueByDepartment,
  getRevenueSeries,
  getStockValue,
  getTurnaround,
  getWardOccupancy,
} from "@/lib/queries/analytics"
import { formatCurrency, formatNumber } from "@/lib/format"

export const metadata: Metadata = { title: "Analytics" }
export const dynamic = "force-dynamic"

export default async function AnalyticsPage() {
  const context = await requirePermission("analytics:view", { nextPath: "/analytics" })

  const [kpi, revenue, byDepartment, opd, wards, payer, stock, payroll, tat] = await Promise.all([
    getKpiCards(context),
    getRevenueSeries(context, 6),
    getRevenueByDepartment(context, 6),
    getOpdSeries(context, 6),
    getWardOccupancy(context),
    getPayerMix(context),
    getStockValue(context),
    getPayrollSeries(context, 6),
    getTurnaround(context),
  ])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Analytics"
        description="Money in, beds filled, patients seen and how long a result takes — computed from the ledger, not from a spreadsheet."
        icon={BarChart3}
        breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Analytics" }]}
        actions={
          <Button asChild size="sm" variant="outline">
            <Link href="/reports">
              <Receipt /> Reports & exports
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Billed this month"
          value={formatCurrency(kpi.monthRevenue)}
          icon={TrendingUp}
          hint={
            kpi.revenueGrowth === null
              ? "First month of data"
              : `${kpi.revenueGrowth > 0 ? "+" : ""}${kpi.revenueGrowth}% vs last month`
          }
        />
        <StatCard
          label="Collected this month"
          value={formatCurrency(kpi.collections)}
          icon={Receipt}
          hint={`${formatCurrency(kpi.outstanding)} still outstanding`}
        />
        <StatCard
          label="Beds occupied"
          value={`${kpi.occupied} / ${kpi.beds}`}
          icon={BedDouble}
          hint={`${kpi.occupancy}% occupancy across the facility`}
        />
        <StatCard
          label="Appointments today"
          value={formatNumber(kpi.todayOpd)}
          icon={Users}
          hint={`${formatCurrency(kpi.todayRevenue)} billed today`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Billed against collected — six months</CardTitle>
          </CardHeader>
          <CardContent>
            <RevenueTrend data={revenue} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Who settles the bill</CardTitle>
          </CardHeader>
          <CardContent>
            <PayerMix data={payer} />
            <p className="mt-2 text-xs text-muted-foreground">
              {formatCurrency(payer.reduce((total, row) => total + row.value, 0))} invoiced across
              all live invoices.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Revenue by service line</CardTitle>
          </CardHeader>
          <CardContent>
            {byDepartment.byDepartment.length === 0 ? (
              <Empty />
            ) : (
              <RevenueByDepartment data={byDepartment.byDepartment} />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Occupancy</CardTitle>
          </CardHeader>
          <CardContent>
            <Gauge value={kpi.occupancy} label="beds occupied" />
            <div className="mt-2 space-y-1 text-xs text-muted-foreground">
              <p>
                {wards.reduce((total, ward) => total + ward.cleaning, 0)} beds in cleaning ·{" "}
                {wards.reduce((total, ward) => total + ward.available, 0)} free
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Outpatient footfall</CardTitle>
          </CardHeader>
          <CardContent>
            <OpdFootfall data={opd} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Occupancy by ward</CardTitle>
          </CardHeader>
          <CardContent>
            {wards.length === 0 ? <Empty /> : <OccupancyBars data={wards} />}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Laboratory turnaround</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Verified results" value={formatNumber(tat.lab.samples)} />
            <Row
              label="Average"
              value={tat.lab.averageMinutes === null ? "—" : `${tat.lab.averageMinutes} min`}
            />
            <Row
              label="90th percentile"
              value={tat.lab.p90Minutes === null ? "—" : `${tat.lab.p90Minutes} min`}
            />
            <Row label="Within 4 hours" value={`${tat.lab.withinFourHours}%`} />
            <p className="pt-1 text-xs text-muted-foreground">
              Measured from sample collection (or order time) to verification.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Imaging turnaround</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Reported studies" value={formatNumber(tat.radiology.studies)} />
            <Row
              label="Average"
              value={
                tat.radiology.averageMinutes === null ? "—" : `${tat.radiology.averageMinutes} min`
              }
            />
            <Row
              label="90th percentile"
              value={
                tat.radiology.p90Minutes === null ? "—" : `${tat.radiology.p90Minutes} min`
              }
            />
            <p className="pt-1 text-xs text-muted-foreground">
              From the study being performed to the report being filed.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Stock on the shelf</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">Value at last cost</span>
              <span className="text-lg font-semibold">{formatCurrency(stock.totalValue)}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              {stock.belowReorder} item(s) at or below their reorder level.
            </p>
            <StockValueChart data={stock.byCategory} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Payroll cost</CardTitle>
          <Button asChild size="xs" variant="ghost">
            <Link href="/payroll">
              <Activity /> Payroll
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {payroll.length === 0 ? (
            <Empty />
          ) : (
            <PayrollTrend data={payroll.map((row) => ({ ...row }))} />
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  )
}

function Empty() {
  return (
    <p className="py-8 text-center text-sm text-muted-foreground">
      Nothing to chart yet — this fills in as the hospital is used.
    </p>
  )
}

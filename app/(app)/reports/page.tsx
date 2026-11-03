import type { Metadata } from "next"
import Link from "next/link"
import { Download, FileSpreadsheet, Filter } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { resolveRange } from "@/lib/analytics/rules"
import { REPORTS, findReport, type ReportColumn, type ReportRow } from "@/lib/reports/catalog"
import { requirePermission } from "@/lib/rbac/guard"
import { formatCurrency, formatDate, formatDateTime, formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Reports" }
export const dynamic = "force-dynamic"

const PREVIEW_ROWS = 100

const QUICK_RANGES = [
  { label: "Today", days: 0 },
  { label: "7 days", days: 6 },
  { label: "30 days", days: 29 },
  { label: "90 days", days: 89 },
]

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const context = await requirePermission("report:view", { nextPath: "/reports" })
  const params = await searchParams

  const range = resolveRange(asString(params.from), asString(params.to))
  const available = REPORTS.filter((report) => context.can(report.permission))
  const definition = findReport(asString(params.report)) ?? available[0] ?? null

  if (!definition || !context.can(definition.permission)) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Reports"
          description="Reports you have permission to open."
          icon={FileSpreadsheet}
          breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Reports" }]}
        />
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            None of the report catalogue is open to your role.
          </CardContent>
        </Card>
      </div>
    )
  }

  const rows = await definition.run(context, range)
  const canExport = context.can("report:export")
  const href = (next: Record<string, string | undefined>) => {
    const query = new URLSearchParams()
    const merged = {
      report: definition.key,
      from: range.fromISO,
      to: range.toISO,
      ...next,
    }
    for (const [key, value] of Object.entries(merged)) {
      if (value) query.set(key, value)
    }
    return `/reports?${query.toString()}`
  }
  const exportHref = `/api/reports/${definition.key}?from=${range.fromISO}&to=${range.toISO}`

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports"
        description={`${available.length} report(s) open to your role. Same query drives the table and the CSV.`}
        icon={FileSpreadsheet}
        breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Reports" }]}
        actions={
          canExport ? (
            <Button asChild size="sm">
              <a href={exportHref}>
                <Download /> Export CSV
              </a>
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">
              Your role can view but not export.
            </span>
          )
        }
      />

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <nav className="space-y-1" aria-label="Report catalogue">
          {available.map((report) => (
            <Link
              key={report.key}
              href={href({ report: report.key })}
              className={cn(
                "block rounded-md px-3 py-2 text-sm transition-colors",
                report.key === definition.key
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {report.title}
            </Link>
          ))}
        </nav>

        <Card>
          <CardHeader className="gap-3">
            <div>
              <CardTitle className="text-base">{definition.title}</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">{definition.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Filter className="size-3" /> {formatDate(range.from)} — {formatDate(range.to)}
              </span>
              {QUICK_RANGES.map((preset) => {
                const to = new Date()
                const from = new Date(to.getTime() - preset.days * 86_400_000)
                return (
                  <Button key={preset.label} asChild size="xs" variant="outline">
                    <Link
                      href={href({
                        from: from.toISOString().slice(0, 10),
                        to: to.toISOString().slice(0, 10),
                      })}
                    >
                      {preset.label}
                    </Link>
                  </Button>
                )
              })}
            </div>
          </CardHeader>
          <CardContent className="px-0">
            {rows.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                No rows in this period.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-y bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                        {definition.columns.map((column) => (
                          <th
                            key={column.key}
                            className={cn(
                              "whitespace-nowrap px-3 py-2 font-medium",
                              isNumeric(column) ? "text-right" : "text-left"
                            )}
                          >
                            {column.header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, PREVIEW_ROWS).map((row, index) => (
                        <tr key={index} className="border-b last:border-0 hover:bg-muted/30">
                          {definition.columns.map((column) => (
                            <td
                              key={column.key}
                              className={cn(
                                "whitespace-nowrap px-3 py-2",
                                isNumeric(column) && "text-right tabular-nums"
                              )}
                            >
                              {renderCell(column, row)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="px-4 pt-3 text-xs text-muted-foreground">
                  {rows.length > PREVIEW_ROWS
                    ? `Showing the first ${PREVIEW_ROWS} of ${formatNumber(rows.length)} row(s) — the export contains all of them.`
                    : `${formatNumber(rows.length)} row(s).`}
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">About exports</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-xs text-muted-foreground">
          <p>
            CSV money columns are plain numbers with two decimals — no currency symbol and no
            thousands separators, so spreadsheets and accounting tools read them as amounts.
          </p>
          <p>
            Cells beginning with <code>=</code>, <code>+</code>, <code>-</code> or <code>@</code>{" "}
            are prefixed with an apostrophe to stop a patient name being executed as a formula.
          </p>
          <p>Every export is recorded in the audit trail with its row count and date range.</p>
        </CardContent>
      </Card>
    </div>
  )
}

function asString(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined
}

function isNumeric(column: ReportColumn) {
  return column.format === "currency" || column.format === "number" || column.format === "percent"
}

function renderCell(column: ReportColumn, row: ReportRow): string {
  const raw = row[column.key]
  if (raw === null || raw === undefined || raw === "") return "—"
  switch (column.format) {
    case "currency":
      return formatCurrency(Number(raw))
    case "number":
      return formatNumber(Number(raw))
    case "percent":
      return `${Number(raw)}%`
    case "date":
      return formatDate(raw as Date | string)
    case "datetime":
      return formatDateTime(raw as Date | string)
    default:
      return String(raw)
  }
}

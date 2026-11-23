import type { Metadata } from "next"
import Link from "next/link"
import {
  AlertCircle,
  BadgeIndianRupee,
  FileText,
  Receipt,
  Wallet,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import {
  AgeingTag,
  InvoiceStatusBadge,
  PaymentMethodTag,
} from "@/components/billing/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getBillingStats,
  listInvoices,
  type BillingScope,
} from "@/lib/queries/billing"
import { formatCurrency, formatDateTime, formatRelative } from "@/lib/format"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Billing" }
export const dynamic = "force-dynamic"

const SCOPES: { key: BillingScope; label: string }[] = [
  { key: "unpaid", label: "Awaiting payment" },
  { key: "today", label: "Raised today" },
  { key: "draft", label: "Drafts" },
  { key: "open", label: "Open" },
  { key: "all", label: "All invoices" },
]

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string; q?: string }>
}) {
  const context = await requirePermission("billing:read", {
    nextPath: "/billing",
  })
  const params = await searchParams
  const scope = (SCOPES.find((item) => item.key === params.scope)?.key ??
    "unpaid") as BillingScope

  const [rows, stats] = await Promise.all([
    listInvoices(context, { scope, q: params.q }),
    getBillingStats(context),
  ])

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number) => formatCurrency(value, { currency, locale })

  return (
    <div className="space-y-4">
      <PageHeader
        title="Billing"
        description="Charges as they happen, invoices as they are raised, and the money that has actually arrived."
        icon={Receipt}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Billing" },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/billing/charges">
                <Wallet /> Unbilled charges
                {stats.unbilledCount > 0 ? (
                  <span className="text-destructive-foreground ml-1 rounded bg-destructive px-1 text-[10px]">
                    {stats.unbilledCount}
                  </span>
                ) : null}
              </Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href="/billing/tariffs">
                <FileText /> Tariffs
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/insurance">Insurance</Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Collected today"
          value={money(stats.collectedToday)}
          hint={`${stats.invoicesToday} invoice(s) raised today`}
          icon={BadgeIndianRupee}
        />
        <StatCard
          label="Outstanding"
          value={money(stats.outstanding)}
          hint={`${stats.openInvoices} open · ${stats.overdue} overdue`}
          icon={Wallet}
          className={stats.overdue > 0 ? "border-amber-500/40" : undefined}
        />
        <StatCard
          label="Unbilled charges"
          value={money(stats.unbilledAmount)}
          hint={`${stats.unbilledCount} charge(s) waiting for an invoice`}
          icon={AlertCircle}
          className={stats.unbilledCount > 0 ? "border-sky-500/40" : undefined}
        />
        <StatCard
          label="Claims in flight"
          value={money(stats.claimsAmount)}
          hint={`${stats.claimsPending} claim(s) awaiting a decision`}
          icon={FileText}
        />
      </div>

      {stats.collectionsByMethod.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
          <span className="text-xs text-muted-foreground">
            Today by method:
          </span>
          {stats.collectionsByMethod.map((row) => (
            <span
              key={row.method}
              className="flex items-center gap-1.5 text-xs"
            >
              <PaymentMethodTag method={row.method} />
              <span className="tabular-nums">{money(row.amount)}</span>
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        {SCOPES.map((item) => (
          <Button
            key={item.key}
            asChild
            size="xs"
            variant={item.key === scope ? "default" : "outline"}
          >
            <Link href={`/billing?scope=${item.key}`}>{item.label}</Link>
          </Button>
        ))}
        <form className="ml-auto" action="/billing">
          <input type="hidden" name="scope" value={scope} />
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Invoice no, UHID or name…"
            className="h-7 w-56 rounded-md border border-input bg-background px-2 text-xs"
          />
        </form>
      </div>

      <DataGrid
        searchable={false}
        columns={[
          { id: "invoice", header: "Invoice" },
          { id: "patient", header: "Patient" },
          { id: "type", header: "Type" },
          { id: "total", header: "Total", align: "right" },
          { id: "paid", header: "Paid", align: "right" },
          { id: "balance", header: "Balance", align: "right" },
          { id: "status", header: "Status" },
          { id: "raised", header: "Raised", align: "right" },
        ]}
        rows={rows.map((invoice) => ({
          id: String(invoice.id),
          className: "hover:bg-muted/40",
          cells: {
            invoice: (
              <>
                <Link
                  href={`/billing/${invoice.id}`}
                  className="font-mono text-[11px] hover:underline"
                >
                  {invoice.invoiceNo}
                </Link>
                <p className="text-[10px] text-muted-foreground">
                  {invoice._count.items} line(s)
                  {invoice._count.claims > 0
                    ? ` · ${invoice._count.claims} claim`
                    : ""}
                </p>
              </>
            ),
            patient: (
              <>
                <Link
                  href={`/patients/${invoice.patient.id}`}
                  className="hover:underline"
                >
                  {invoice.patient.firstName} {invoice.patient.lastName}
                </Link>
                <p className="font-mono text-[10px] text-muted-foreground">
                  {invoice.patient.mrn}
                </p>
              </>
            ),
            type: (
              <>
                {invoice.type}
                {invoice.admission ? (
                  <span className="block font-mono text-[10px] text-muted-foreground">
                    {invoice.admission.admissionNo}
                  </span>
                ) : null}
              </>
            ),
            total: <>{money(Number(invoice.totalAmount))}</>,
            paid: (
              <>
                {money(Number(invoice.paidAmount))}
                {Number(invoice.insuranceAmount) > 0 ? (
                  <span className="block text-[10px] text-muted-foreground">
                    + {money(Number(invoice.insuranceAmount))} insurer
                  </span>
                ) : null}
              </>
            ),
            balance: <>{money(Number(invoice.balanceAmount))}</>,
            status: (
              <>
                <div className="flex flex-wrap items-center gap-1">
                  <InvoiceStatusBadge status={invoice.status} />
                  {invoice.status !== "PAID" &&
                  invoice.status !== "CANCELLED" ? (
                    <AgeingTag bucket={overdueBucket(invoice.dueDate)} />
                  ) : null}
                </div>
              </>
            ),
            raised: (
              <>
                {invoice.issuedAt ? formatRelative(invoice.issuedAt) : "draft"}
                <span className="block">
                  {formatDateTime(invoice.createdAt)}
                </span>
              </>
            ),
          },
        }))}
        emptyState="Nothing in this bucket. Charges waiting to be billed live under “Unbilled charges”."
      />

      <p className="text-[11px] text-muted-foreground">
        Totals are computed server-side from stored lines; the counter never
        sends an amount the server trusts. Balance = total − payments − what the
        insurer has approved.
      </p>
    </div>
  )
}

function overdueBucket(dueDate: Date | null): string {
  if (!dueDate) return "current"
  const days = Math.floor((Date.now() - dueDate.getTime()) / 86_400_000)
  if (days <= 0) return "current"
  if (days <= 30) return "0-30"
  if (days <= 60) return "31-60"
  if (days <= 90) return "61-90"
  return "90+"
}

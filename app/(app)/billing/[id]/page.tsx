import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Printer, Receipt, ShieldCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import {
  AgeingTag,
  ChargeSourceBadge,
  ClaimStatusBadge,
  InvoiceStatusBadge,
  PaymentMethodTag,
  RefundStatusBadge,
} from "@/components/billing/status-badges"
import {
  AddInvoiceLineButton,
  ApplyAdvanceButton,
  ApplyDiscountButton,
  CreateClaimButton,
  DecideRefundButtons,
  IssueInvoiceButton,
  RecordPaymentButton,
  RefundButton,
  VoidInvoiceButton,
} from "@/components/billing/invoice-actions"
import { requirePermission } from "@/lib/rbac/guard"
import { getInvoice } from "@/lib/queries/billing"
import { listPolicies, getPatientLedger } from "@/lib/queries/billing"
import { logPhiView } from "@/lib/audit/phi"
import { gstSplit, toNumber } from "@/lib/billing/money"
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Invoice" }
export const dynamic = "force-dynamic"

export default async function InvoicePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const context = await requirePermission("billing:read", {
    nextPath: "/billing",
  })
  const { id } = await params

  const invoice = await getInvoice(context, id)
  if (!invoice) notFound()

  await logPhiView(context, {
    patientId: invoice.patient.id,
    entityLabel: `invoice ${invoice.invoiceNo}`,
    path: `/billing/${invoice.id}`,
  })

  const [ledger, policies] = await Promise.all([
    getPatientLedger(context, invoice.patient.id),
    listPolicies(context, { patientId: invoice.patient.id }),
  ])

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number | string | { toString(): string }) =>
    formatCurrency(toNumber(value), { currency, locale })

  const tax = gstSplit(toNumber(invoice.taxAmount))
  const advances = ledger.payments
    .filter(
      (payment) => payment.isAdvance && toNumber(payment.unappliedAmount) > 0
    )
    .map((payment) => ({
      id: payment.id,
      paymentNo: payment.paymentNo,
      unappliedAmount: toNumber(payment.unappliedAmount),
      method: payment.method,
    }))
  const open = invoice.status !== "CANCELLED" && invoice.status !== "DRAFT"
  const payable = invoice.balance.balance

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Invoice ${invoice.invoiceNo}`}
        description={`${invoice.patient.firstName} ${invoice.patient.lastName} · ${invoice.patient.mrn} · ${invoice.type}`}
        icon={Receipt}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Billing", href: "/billing" },
          { label: invoice.invoiceNo },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="ghost">
              <Link href="/billing">
                <ArrowLeft /> Worklist
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={`/print/invoice/${invoice.id}`} target="_blank">
                <Printer /> {invoice.status === "DRAFT" ? "Preview" : "Print"}
              </Link>
            </Button>
            {invoice.status === "DRAFT" ? (
              <IssueInvoiceButton invoiceId={invoice.id} />
            ) : (
              context.can("payment:record") && (
                <RecordPaymentButton
                  invoiceId={invoice.id}
                  balance={payable}
                  currency={currency}
                  locale={locale}
                  disabled={!open}
                />
              )
            )}
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Lines</CardTitle>
              <div className="flex flex-wrap items-center gap-1.5">
                <InvoiceStatusBadge status={invoice.status} />
                {open ? <AgeingTag bucket={invoice.ageing} /> : null}
                {context.can("billing:update") && open ? (
                  <AddInvoiceLineButton invoiceId={invoice.id} />
                ) : null}
              </div>
            </CardHeader>
            <CardContent>
              <DataGrid
                columns={[
                  { id: "description", header: "Description", wrap: true },
                  { id: "type", header: "Type" },
                  { id: "qty", header: "Qty", align: "right" },
                  { id: "rate", header: "Rate", align: "right" },
                  { id: "tax", header: "Tax", align: "right" },
                  { id: "amount", header: "Amount", align: "right" },
                ]}
                rows={invoice.items.map((item) => ({
                  id: String(item.id),
                  cells: {
                    description: (
                      <>
                        {item.description}
                        <span className="block text-[10px] text-muted-foreground">
                          {formatDate(item.serviceDate)}
                        </span>
                      </>
                    ),
                    type: (
                      <>
                        <ChargeSourceBadge source={item.sourceType} />
                      </>
                    ),
                    qty: <>{toNumber(item.quantity)}</>,
                    rate: <>{money(item.unitPrice)}</>,
                    tax: <>{toNumber(item.taxRate)}%</>,
                    amount: <>{money(item.lineTotal)}</>,
                  },
                }))}
              />

              <div className="mt-3 space-y-1 border-t pt-3 text-xs">
                <Row label="Subtotal" value={money(invoice.subtotal)} />
                {toNumber(invoice.discountAmount) > 0 ? (
                  <Row
                    label={`Discount${
                      invoice.discountType === "PERCENT"
                        ? ` (${toNumber(invoice.discountValue)}%)`
                        : ""
                    }`}
                    value={`− ${money(invoice.discountAmount)}`}
                    hint={invoice.discountReason ?? undefined}
                  />
                ) : null}
                {toNumber(invoice.taxAmount) > 0 ? (
                  <>
                    <Row label="CGST" value={money(tax.cgst)} muted />
                    <Row label="SGST" value={money(tax.sgst)} muted />
                  </>
                ) : null}
                {toNumber(invoice.roundOff) !== 0 ? (
                  <Row
                    label="Round off"
                    value={money(invoice.roundOff)}
                    muted
                  />
                ) : null}
                <Row label="Total" value={money(invoice.totalAmount)} strong />
                <Row label="Received" value={money(invoice.paidAmount)} muted />
                {toNumber(invoice.insuranceAmount) > 0 ? (
                  <Row
                    label="Insurer share"
                    value={money(invoice.insuranceAmount)}
                    muted
                  />
                ) : null}
                <Row
                  label="Balance"
                  value={money(invoice.balanceAmount)}
                  strong
                />
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5 border-t pt-3">
                {context.can("billing:discount") && open ? (
                  <ApplyDiscountButton
                    invoiceId={invoice.id}
                    gross={
                      toNumber(invoice.subtotal) -
                      toNumber(invoice.discountAmount) +
                      toNumber(invoice.taxAmount)
                    }
                    canApprove={context.can("billing:approve")}
                    currency={currency}
                    locale={locale}
                  />
                ) : null}
                {context.can("payment:record") && open ? (
                  <ApplyAdvanceButton
                    invoiceId={invoice.id}
                    balance={payable}
                    advances={advances}
                    currency={currency}
                    locale={locale}
                  />
                ) : null}
                {context.can("insurance:create") && open ? (
                  <CreateClaimButton
                    invoiceId={invoice.id}
                    balance={payable}
                    policies={policies.map((policy) => ({
                      id: policy.id,
                      label: `${policy.insurerName} · ${policy.policyNo}`,
                    }))}
                    currency={currency}
                    locale={locale}
                  />
                ) : null}
                <VoidInvoiceButton
                  invoiceId={invoice.id}
                  canVoid={context.can("billing:void")}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Payments</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {invoice.allocations.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nothing received yet.
                </p>
              ) : (
                invoice.allocations.map((allocation) => (
                  <div
                    key={allocation.id}
                    className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-xs"
                  >
                    <span className="font-mono text-[11px]">
                      {allocation.payment.paymentNo}
                    </span>
                    <PaymentMethodTag method={allocation.payment.method} />
                    {allocation.payment.isAdvance ? (
                      <span className="text-[10px] text-muted-foreground">
                        advance applied
                      </span>
                    ) : null}
                    <span className="ml-auto tabular-nums">
                      {money(allocation.amount)}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {formatDateTime(allocation.payment.receivedAt)}
                    </span>
                    {context.can("payment:refund") ? (
                      <RefundButton
                        paymentId={allocation.payment.id}
                        invoiceId={invoice.id}
                        maxAmount={toNumber(allocation.amount)}
                        currency={currency}
                        locale={locale}
                      />
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {invoice.claims.length > 0 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                  <ShieldCheck className="size-3.5" /> Insurance
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {invoice.claims.map((claim) => (
                  <div
                    key={claim.id}
                    className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-xs"
                  >
                    <Link
                      href={`/insurance/${claim.id}`}
                      className="font-mono text-[11px] hover:underline"
                    >
                      {claim.claimNo}
                    </Link>
                    <ClaimStatusBadge status={claim.status} />
                    <span className="text-[10px] text-muted-foreground">
                      {claim.policy?.insurerName ?? "No policy"}
                      {claim.policy ? ` · ${claim.policy.policyNo}` : ""}
                    </span>
                    <span className="ml-auto tabular-nums">
                      claimed {money(claim.claimedAmount)}
                      {toNumber(claim.approvedAmount) > 0 ? (
                        <span className="text-muted-foreground">
                          {" "}
                          · approved {money(claim.approvedAmount)}
                        </span>
                      ) : null}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              <Link
                href={`/patients/${invoice.patient.id}`}
                className="font-medium hover:underline"
              >
                {invoice.patient.firstName} {invoice.patient.lastName}
              </Link>
              <p className="font-mono text-[10px] text-muted-foreground">
                {invoice.patient.mrn}
              </p>
              <p className="text-muted-foreground">
                {invoice.patient.phone ?? "No phone"}
              </p>
              {invoice.encounter ? (
                <Link
                  href={`/encounters/${invoice.encounter.id}`}
                  className="block text-[11px] hover:underline"
                >
                  Chart {invoice.encounter.encounterNo}
                </Link>
              ) : null}
              {invoice.admission ? (
                <Link
                  href={`/ipd/${invoice.admission.id}`}
                  className="block text-[11px] hover:underline"
                >
                  Stay {invoice.admission.admissionNo}
                  {invoice.admission.ward
                    ? ` · ${invoice.admission.ward.name}`
                    : ""}
                </Link>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Account</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Unbilled charges</span>
                <span className="tabular-nums">
                  {money(ledger.unbilledAmount)}
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Advance available</span>
                <span className="tabular-nums">
                  {money(ledger.advanceAvailable)}
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">
                  Outstanding across bills
                </span>
                <span className="tabular-nums">
                  {money(ledger.outstanding)}
                </span>
              </p>
              {ledger.unbilledCount > 0 && context.can("billing:create") ? (
                <Button asChild size="xs" variant="outline" className="mt-1">
                  <Link
                    href={`/billing/charges?patientId=${invoice.patient.id}`}
                  >
                    Bill unbilled charges
                  </Link>
                </Button>
              ) : null}
            </CardContent>
          </Card>

          {invoice.refunds?.length > 0 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Refunds</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-xs">
                {invoice.refunds.map((refund) => (
                  <div
                    key={refund.id}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span className="font-mono text-[11px]">
                      {refund.refundNo}
                    </span>
                    <RefundStatusBadge status={refund.status} />
                    <span className="tabular-nums">{money(refund.amount)}</span>
                    <p className="w-full truncate text-[10px] text-muted-foreground">
                      {refund.reason}
                    </p>
                    {context.can("billing:approve") ? (
                      <DecideRefundButtons
                        refundId={refund.id}
                        status={refund.status}
                        amount={toNumber(refund.amount)}
                        currency={currency}
                        locale={locale}
                      />
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Audit</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-[11px] text-muted-foreground">
              <p>Raised {formatDateTime(invoice.createdAt)}</p>
              <p>{invoice.createdBy ? `by ${invoice.createdBy.name}` : "—"}</p>
              {invoice.issuedAt ? (
                <p>Issued {formatDateTime(invoice.issuedAt)}</p>
              ) : null}
              {invoice.discountApprovedBy ? (
                <p>
                  Discount approved by {invoice.discountApprovedBy.name} on{" "}
                  {invoice.discountApprovedAt
                    ? formatDateTime(invoice.discountApprovedAt)
                    : "—"}
                </p>
              ) : null}
              {invoice.cancelledReason ? (
                <p className="text-destructive">
                  Cancelled: {invoice.cancelledReason}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function Row({
  label,
  value,
  strong,
  muted,
  hint,
}: {
  label: string
  value: string
  strong?: boolean
  muted?: boolean
  hint?: string
}) {
  return (
    <p className="flex items-baseline justify-between gap-2">
      <span className={muted ? "text-muted-foreground" : ""}>
        {label}
        {hint ? (
          <span className="block text-[10px] text-muted-foreground">
            {hint}
          </span>
        ) : null}
      </span>
      <span className={`tabular-nums ${strong ? "text-sm font-medium" : ""}`}>
        {value}
      </span>
    </p>
  )
}

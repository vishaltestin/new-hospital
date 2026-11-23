import Link from "next/link"

import { ReceiveAdvanceButton } from "@/components/billing/receive-advance"
import { PostBedChargesButton } from "@/components/billing/post-bed-charges-button"
import { Receipt, Wallet } from "lucide-react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { RaiseInvoiceButton } from "@/components/billing/charge-forms"
import { InvoiceStatusBadge } from "@/components/billing/status-badges"
import type { SessionContext } from "@/lib/auth/session"
import { prisma } from "@/lib/prisma"
import { getEncounterBilling, getPatientLedger } from "@/lib/queries/billing"
import { formatCurrency } from "@/lib/format"
import { toNumber } from "@/lib/billing/money"

/**
 * Compact money strip for a chart, a stay, or the patient record. Shows what is
 * still unbilled (and offers to invoice it) plus the last few invoices, so the
 * clinician never has to leave the chart to see whether the visit is settled.
 */
export async function BillingPanel({
  context,
  patientId,
  patientName,
  encounterId,
  admissionId,
  active = true,
}: {
  context: SessionContext
  patientId: string
  patientName?: string
  encounterId?: string
  admissionId?: string
  /** False once the stay is discharged: no deposits or bed posting, only the ledger. */
  active?: boolean
}) {
  const [data, advance] = await Promise.all([
    getEncounterBilling(context, {
      patientId,
      encounterId,
      admissionId,
    }),
    admissionId
      ? prisma.payment.aggregate({
          where: {
            patientId,
            isAdvance: true,
            status: "COMPLETED",
            organizationId: context.organizationId ?? "",
          },
          _sum: { unappliedAmount: true },
        })
      : Promise.resolve(null),
  ])
  const advanceInHand = advance
    ? toNumber(advance._sum.unappliedAmount ?? 0)
    : 0

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number) => formatCurrency(value, { currency, locale })

  const unbilled = data.unbilled
  const unbilledTotal = unbilled.reduce(
    (sum, charge) => sum + toNumber(charge.netAmount),
    0
  )
  const unbilledIds = unbilled.map((charge) => charge.id)
  const shortfall = admissionId ? Math.max(0, unbilledTotal - advanceInHand) : 0

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
            <Wallet className="size-3.5" /> Billing
          </CardTitle>
          {admissionId &&
          active &&
          patientName &&
          context.can("payment:record") ? (
            <ReceiveAdvanceButton
              patientId={patientId}
              patientName={patientName}
              suggestedAmount={
                shortfall > 0 ? Math.ceil(shortfall / 1000) * 1000 : undefined
              }
              context="IPD deposit"
              size="xs"
              variant="ghost"
              className="-mr-2 text-primary"
            />
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-2 text-xs">
        {admissionId && !active && advanceInHand > 0 ? (
          <div className="rounded-md bg-amber-500/10 px-2.5 py-2 text-amber-900 dark:text-amber-200">
            <p className="flex justify-between gap-2">
              <span>Unused advance</span>
              <span className="font-medium tabular-nums">
                {money(advanceInHand)}
              </span>
            </p>
            <p className="mt-0.5 text-[11px] opacity-80">
              Stay closed. Refund it or apply it to another bill from the
              patient account.
            </p>
          </div>
        ) : null}
        {admissionId && active ? (
          <div
            className={
              shortfall > 0
                ? "rounded-md bg-amber-500/10 px-2.5 py-2 text-amber-900 dark:text-amber-200"
                : "rounded-md bg-emerald-500/10 px-2.5 py-2 text-emerald-900 dark:text-emerald-200"
            }
          >
            <p className="flex justify-between gap-2">
              <span>Advance in hand</span>
              <span className="font-medium tabular-nums">
                {money(advanceInHand)}
              </span>
            </p>
            <p className="mt-0.5 text-[11px] opacity-80">
              {shortfall > 0
                ? `Running charges exceed the deposit by ${money(shortfall)}.`
                : "Deposit covers the running charges."}
            </p>
          </div>
        ) : null}
        {admissionId && active && context.can("billing:create") ? (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">
              Bed nights post on transfer and discharge, or on demand.
            </span>
            <PostBedChargesButton admissionId={admissionId} />
          </div>
        ) : null}
        <p className="flex items-baseline justify-between gap-2">
          <span className="text-muted-foreground">
            Unbilled ({unbilled.length} charge{unbilled.length === 1 ? "" : "s"}
            )
          </span>
          <span className="tabular-nums">{money(unbilledTotal)}</span>
        </p>

        {unbilled.length > 0 ? (
          <div className="space-y-1">
            {unbilled.slice(0, 4).map((charge) => (
              <p
                key={charge.id}
                className="flex justify-between gap-2 text-[11px]"
              >
                <span className="truncate text-muted-foreground">
                  {charge.description}
                </span>
                <span className="tabular-nums">
                  {money(toNumber(charge.netAmount))}
                </span>
              </p>
            ))}
            {unbilled.length > 4 ? (
              <p className="text-[10px] text-muted-foreground">
                + {unbilled.length - 4} more
              </p>
            ) : null}
            {context.can("billing:create") ? (
              <div className="pt-1">
                <RaiseInvoiceButton
                  patientId={patientId}
                  chargeIds={unbilledIds}
                  amount={unbilledTotal}
                  currency={currency}
                  locale={locale}
                />
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            Nothing waiting to be billed on this visit.
          </p>
        )}

        {data.invoices.length > 0 ? (
          <div className="space-y-1 border-t pt-2">
            {data.invoices.map((invoice) => (
              <div key={invoice.id} className="flex items-center gap-1.5">
                <Link
                  href={`/billing/${invoice.id}`}
                  className="font-mono text-[10px] hover:underline"
                >
                  {invoice.invoiceNo}
                </Link>
                <InvoiceStatusBadge status={invoice.status} />
                <span className="ml-auto tabular-nums">
                  {money(toNumber(invoice.totalAmount))}
                </span>
              </div>
            ))}
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-2 border-t pt-2 text-[10px]">
          <Link
            href={`/billing/charges?patientId=${patientId}`}
            className="hover:underline"
          >
            All charges
          </Link>
          <Link href={`/patients/${patientId}`} className="hover:underline">
            <Receipt className="mr-0.5 inline size-3" /> Account
          </Link>
        </div>
      </CardContent>
    </Card>
  )
}

/** Patient-level money card for the 360 record. */
export async function PatientAccountCard({
  context,
  patientId,
  patientName,
}: {
  context: SessionContext
  patientId: string
  patientName?: string
}) {
  const ledger = await getPatientLedger(context, patientId)
  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number) => formatCurrency(value, { currency, locale })

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
            <Receipt className="size-3.5" /> Account
          </CardTitle>
          {patientName && context.can("payment:record") ? (
            <ReceiveAdvanceButton
              patientId={patientId}
              patientName={patientName}
              size="xs"
              variant="ghost"
              className="-mr-2 text-primary"
            />
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-1 text-xs">
        <p className="flex justify-between gap-2">
          <span className="text-muted-foreground">Outstanding</span>
          <span className="tabular-nums">{money(ledger.outstanding)}</span>
        </p>
        <p className="flex justify-between gap-2">
          <span className="text-muted-foreground">Advance in hand</span>
          <span className="tabular-nums">{money(ledger.advanceAvailable)}</span>
        </p>
        <p className="flex justify-between gap-2">
          <span className="text-muted-foreground">Unbilled</span>
          <span className="tabular-nums">{money(ledger.unbilledAmount)}</span>
        </p>
        <p className="flex justify-between gap-2">
          <span className="text-muted-foreground">Invoices</span>
          <span className="tabular-nums">{ledger.invoices.length}</span>
        </p>
        {ledger.invoices.slice(0, 3).map((invoice) => (
          <div
            key={invoice.id}
            className="flex items-center gap-1.5 border-t pt-1"
          >
            <Link
              href={`/billing/${invoice.id}`}
              className="font-mono text-[10px] hover:underline"
            >
              {invoice.invoiceNo}
            </Link>
            <InvoiceStatusBadge status={invoice.status} />
            <span className="ml-auto tabular-nums">
              {money(toNumber(invoice.balanceAmount))}
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

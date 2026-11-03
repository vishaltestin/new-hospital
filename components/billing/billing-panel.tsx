import Link from "next/link"
import { Receipt, Wallet } from "lucide-react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { RaiseInvoiceButton } from "@/components/billing/charge-forms"
import { InvoiceStatusBadge } from "@/components/billing/status-badges"
import type { SessionContext } from "@/lib/auth/session"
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
  encounterId,
  admissionId,
}: {
  context: SessionContext
  patientId: string
  encounterId?: string
  admissionId?: string
}) {
  const data = await getEncounterBilling(context, {
    patientId,
    encounterId,
    admissionId,
  })

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number) => formatCurrency(value, { currency, locale })

  const unbilled = data.unbilled
  const unbilledTotal = unbilled.reduce((sum, charge) => sum + toNumber(charge.netAmount), 0)
  const unbilledIds = unbilled.map((charge) => charge.id)

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
          <Wallet className="size-3.5" /> Billing
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-xs">
        <p className="flex items-baseline justify-between gap-2">
          <span className="text-muted-foreground">
            Unbilled ({unbilled.length} charge{unbilled.length === 1 ? "" : "s"})
          </span>
          <span className="tabular-nums">{money(unbilledTotal)}</span>
        </p>

        {unbilled.length > 0 ? (
          <div className="space-y-1">
            {unbilled.slice(0, 4).map((charge) => (
              <p key={charge.id} className="flex justify-between gap-2 text-[11px]">
                <span className="text-muted-foreground truncate">{charge.description}</span>
                <span className="tabular-nums">{money(toNumber(charge.netAmount))}</span>
              </p>
            ))}
            {unbilled.length > 4 ? (
              <p className="text-muted-foreground text-[10px]">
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
          <p className="text-muted-foreground text-[11px]">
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
          <Link href={`/billing/charges?patientId=${patientId}`} className="hover:underline">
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
}: {
  context: SessionContext
  patientId: string
}) {
  const ledger = await getPatientLedger(context, patientId)
  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number) => formatCurrency(value, { currency, locale })

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
          <Receipt className="size-3.5" /> Account
        </CardTitle>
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
          <div key={invoice.id} className="flex items-center gap-1.5 border-t pt-1">
            <Link
              href={`/billing/${invoice.id}`}
              className="font-mono text-[10px] hover:underline"
            >
              {invoice.invoiceNo}
            </Link>
            <InvoiceStatusBadge status={invoice.status} />
            <span className="ml-auto tabular-nums">{money(toNumber(invoice.balanceAmount))}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

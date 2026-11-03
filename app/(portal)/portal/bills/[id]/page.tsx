import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { NoPortalRecord, StatusPill } from "@/components/portal/portal-parts"
import { requirePermission } from "@/lib/rbac/guard"
import { getPortalBill, getPortalPatient } from "@/lib/queries/portal"
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format"

export const metadata: Metadata = { title: "Bill" }
export const dynamic = "force-dynamic"

export default async function PortalBillPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const context = await requirePermission("portal:access", { nextPath: "/portal/bills" })
  const patient = await getPortalPatient(context)
  if (!patient) return <NoPortalRecord />

  const { id } = await params
  // Scoped lookup: an id belonging to someone else resolves to null, then 404 —
  // indistinguishable from "does not exist", which is the point.
  const bill = await getPortalBill(patient.id, id)
  if (!bill) notFound()

  const rows: { label: string; value: number; strong?: boolean }[] = [
    { label: "Subtotal", value: Number(bill.subtotal) },
    { label: "Discount", value: -Number(bill.discountAmount) },
    { label: "Tax", value: Number(bill.taxAmount) },
    { label: "Total", value: Number(bill.totalAmount), strong: true },
    { label: "Paid", value: -Number(bill.paidAmount) },
    { label: "Insurance share", value: -Number(bill.insuranceAmount) },
    { label: "Balance", value: Number(bill.balanceAmount), strong: true },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button asChild size="xs" variant="ghost">
          <Link href="/portal/bills">
            <ArrowLeft /> All bills
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{bill.invoiceNo}</h1>
          <p className="text-sm text-muted-foreground">
            {patient.name} · {patient.mrn} · issued {formatDate(bill.issuedAt)}
          </p>
        </div>
        <StatusPill status={bill.status} />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Charges</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-left font-medium">Date</th>
                <th className="px-4 py-2 text-left font-medium">Description</th>
                <th className="px-4 py-2 text-right font-medium">Qty</th>
                <th className="px-4 py-2 text-right font-medium">Rate</th>
                <th className="px-4 py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {bill.items.map((item) => (
                <tr key={item.id} className="border-b last:border-0">
                  <td className="whitespace-nowrap px-4 py-2">{formatDate(item.serviceDate)}</td>
                  <td className="px-4 py-2">{item.description}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{item.quantity}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatCurrency(item.unitPrice)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatCurrency(item.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Totals</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {rows.map((row) => (
              <div
                key={row.label}
                className={
                  "flex items-center justify-between " +
                  (row.strong ? "border-t pt-1 font-semibold" : "text-muted-foreground")
                }
              >
                <span>{row.label}</span>
                <span className="tabular-nums">{formatCurrency(row.value)}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Payments received</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {bill.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing received against this bill yet.</p>
            ) : (
              bill.payments.map((payment) => (
                <div key={payment.id} className="flex items-center justify-between text-sm">
                  <span>
                    <span className="block">{payment.method.replace(/_/g, " ").toLowerCase()}</span>
                    <span className="block text-[11px] text-muted-foreground">
                      {payment.paymentNo} · {formatDateTime(payment.receivedAt)}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatCurrency(payment.amount)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-muted-foreground">
        Questions about a charge? Quote {bill.invoiceNo} at the billing counter.
      </p>
    </div>
  )
}

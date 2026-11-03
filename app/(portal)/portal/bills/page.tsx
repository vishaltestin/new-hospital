import type { Metadata } from "next"
import Link from "next/link"
import { ChevronRight } from "lucide-react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { NoPortalRecord, StatusPill } from "@/components/portal/portal-parts"
import { requirePermission } from "@/lib/rbac/guard"
import { getPortalBills, getPortalPatient } from "@/lib/queries/portal"
import { formatCurrency, formatDate } from "@/lib/format"

export const metadata: Metadata = { title: "My bills" }
export const dynamic = "force-dynamic"

export default async function PortalBillsPage() {
  const context = await requirePermission("portal:access", { nextPath: "/portal/bills" })
  const patient = await getPortalPatient(context)
  if (!patient) return <NoPortalRecord />

  const bills = await getPortalBills(patient.id)
  const outstanding = bills.reduce((total, bill) => total + bill.balance, 0)
  const paid = bills.reduce((total, bill) => total + bill.paid, 0)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Bills</h1>
        <p className="text-sm text-muted-foreground">
          {formatCurrency(paid)} paid · {formatCurrency(outstanding)} outstanding.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">All invoices</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {bills.length === 0 ? (
            <p className="px-4 text-sm text-muted-foreground">No bills on record.</p>
          ) : (
            <div className="divide-y">
              {bills.map((bill) => (
                <Link
                  key={bill.id}
                  href={`/portal/bills/${bill.id}`}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{bill.invoiceNo}</span>
                    <span className="block text-[11px] text-muted-foreground">
                      {formatDate(bill.issuedAt)} · {bill.type} · {bill.itemCount} item(s)
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-sm tabular-nums">{formatCurrency(bill.total)}</span>
                    {bill.balance > 0 ? (
                      <span className="block text-[11px] tabular-nums text-amber-600 dark:text-amber-400">
                        {formatCurrency(bill.balance)} due
                      </span>
                    ) : (
                      <span className="block text-[11px] text-muted-foreground">settled</span>
                    )}
                  </span>
                  <StatusPill status={bill.status} />
                  <ChevronRight className="size-4 text-muted-foreground" />
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Payment happens at the hospital counter or through the payment link on your printed bill.
        The portal does not take card details.
      </p>
    </div>
  )
}

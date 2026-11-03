import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Wallet } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { Card, CardContent } from "@/components/ui/card"
import {
  CaptureChargeButton,
  RaiseInvoiceButton,
} from "@/components/billing/charge-forms"
import { ChargeSourceBadge } from "@/components/billing/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { getActiveTariffs, listUnbilledCharges } from "@/lib/queries/billing"
import { listPatients } from "@/lib/queries/patients"
import { formatCurrency, formatDate } from "@/lib/format"
import { toNumber } from "@/lib/billing/money"

export const metadata: Metadata = { title: "Unbilled charges" }
export const dynamic = "force-dynamic"

export default async function UnbilledChargesPage({
  searchParams,
}: {
  searchParams: Promise<{ patientId?: string }>
}) {
  const context = await requirePermission("billing:read", { nextPath: "/billing/charges" })
  const params = await searchParams

  const [worklist, tariffs, patientPage] = await Promise.all([
    listUnbilledCharges(context, { patientId: params.patientId }),
    getActiveTariffs(context),
    listPatients(context, { page: 1, pageSize: 100, sort: "registeredAt", dir: "desc" }),
  ])
  const patients = patientPage.rows

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number) => formatCurrency(value, { currency, locale })

  return (
    <div className="space-y-4">
      <PageHeader
        title="Unbilled charges"
        description="Everything captured at the point of service that has not been put on an invoice yet."
        icon={Wallet}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Billing", href: "/billing" },
          { label: "Unbilled" },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="ghost">
              <Link href="/billing">
                <ArrowLeft /> Invoices
              </Link>
            </Button>
            {context.can("billing:create") ? (
              <CaptureChargeButton
                patients={patients.map((patient) => ({
                  id: patient.id,
                  mrn: patient.mrn,
                  label: `${patient.firstName} ${patient.lastName}`,
                }))}
                tariffs={tariffs.map((tariff) => ({
                  id: tariff.id,
                  code: tariff.code,
                  name: tariff.name,
                  price: toNumber(tariff.price),
                  taxRate: toNumber(tariff.gstRate),
                }))}
                currency={currency}
                locale={locale}
              />
            ) : null}
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="py-3">
            <p className="text-muted-foreground text-[11px]">Waiting to be billed</p>
            <p className="text-lg font-medium tabular-nums">{money(worklist.total)}</p>
            <p className="text-muted-foreground text-[10px]">
              {worklist.charges.length} charge(s) · {worklist.groups.length} patient(s)
            </p>
          </CardContent>
        </Card>
        <Card className="sm:col-span-2">
          <CardContent className="text-muted-foreground py-3 text-[11px]">
            Charges are captured by the ward, lab, pharmacy and radiology as work happens. Billing
            only decides how to group them: one invoice per encounter, per stay, or per visit. Once
            an invoice is raised the charges become <span className="font-medium">INVOICED</span> and
            drop off this list.
          </CardContent>
        </Card>
      </div>

      {worklist.groups.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-12 text-center text-xs">
            Nothing unbilled — every captured charge is already on an invoice.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {worklist.groups.map((group) => (
            <Card key={group.patientId}>
              <CardContent className="space-y-2 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/patients/${group.patientId}`}
                    className="text-sm font-medium hover:underline"
                  >
                    {group.patientName}
                  </Link>
                  <span className="text-muted-foreground font-mono text-[10px]">{group.mrn}</span>
                  {group.admissionNo ? (
                    <span className="text-muted-foreground text-[10px]">
                      stay {group.admissionNo}
                    </span>
                  ) : null}
                  <span className="ml-auto text-xs tabular-nums">{money(group.total)}</span>
                  {context.can("billing:create") ? (
                    <RaiseInvoiceButton
                      patientId={group.patientId}
                      chargeIds={group.chargeIds}
                      amount={group.total}
                      currency={currency}
                      locale={locale}
                    />
                  ) : null}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px]">
                    <thead className="text-muted-foreground">
                      <tr>
                        <th className="py-1 text-left font-medium">Date</th>
                        <th className="py-1 text-left font-medium">Type</th>
                        <th className="py-1 text-left font-medium">Description</th>
                        <th className="py-1 text-right font-medium">Qty</th>
                        <th className="py-1 text-right font-medium">Rate</th>
                        <th className="py-1 text-right font-medium">Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {group.charges.map((charge) => (
                        <tr key={charge.id}>
                          <td className="text-muted-foreground py-1">
                            {formatDate(charge.serviceDate)}
                          </td>
                          <td className="py-1">
                            <ChargeSourceBadge source={charge.sourceType} />
                          </td>
                          <td className="py-1">{charge.description}</td>
                          <td className="py-1 text-right tabular-nums">
                            {toNumber(charge.quantity)}
                          </td>
                          <td className="py-1 text-right tabular-nums">
                            {money(toNumber(charge.unitPrice))}
                          </td>
                          <td className="py-1 text-right tabular-nums">
                            {money(toNumber(charge.netAmount))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

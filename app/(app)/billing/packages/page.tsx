import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, PackageSearch } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { EnrollPackageButton, PackageDialog } from "@/components/billing/price-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { listEnrollments, listPackages } from "@/lib/queries/billing"
import { listPatients } from "@/lib/queries/patients"
import { formatCurrency, formatDate } from "@/lib/format"
import { toNumber } from "@/lib/billing/money"

export const metadata: Metadata = { title: "Packages" }
export const dynamic = "force-dynamic"

export default async function PackagesPage() {
  const context = await requirePermission("package:read", { nextPath: "/billing/packages" })

  const [packages, enrollments, patientPage] = await Promise.all([
    listPackages(context),
    listEnrollments(context),
    listPatients(context, { page: 1, pageSize: 100, sort: "registeredAt", dir: "desc" }),
  ])

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number) => formatCurrency(value, { currency, locale })

  return (
    <div className="space-y-4">
      <PageHeader
        title="Packages"
        description="Bundles sold up front — health checks, maternity, surgical. Enrolling raises one PACKAGE charge and a validity window."
        icon={PackageSearch}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Billing", href: "/billing" },
          { label: "Packages" },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="ghost">
              <Link href="/billing">
                <ArrowLeft /> Invoices
              </Link>
            </Button>
            {context.can("billing:create") ? (
              <EnrollPackageButton
                packages={packages
                  .filter((pkg) => pkg.isActive)
                  .map((pkg) => ({
                    id: pkg.id,
                    code: pkg.code,
                    name: pkg.name,
                    price: toNumber(pkg.price),
                  }))}
                patients={patientPage.rows.map((patient) => ({
                  id: patient.id,
                  mrn: patient.mrn,
                  label: `${patient.firstName} ${patient.lastName}`,
                }))}
                currency={currency}
                locale={locale}
              />
            ) : null}
            {context.can("package:manage") ? (
              <PackageDialog currency={currency} locale={locale} />
            ) : null}
          </div>
        }
      />

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {packages.map((pkg) => (
          <Card key={pkg.id}>
            <CardContent className="space-y-1.5 py-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{pkg.name}</p>
                  <p className="text-muted-foreground font-mono text-[10px]">{pkg.code}</p>
                </div>
                <Badge variant={pkg.isActive ? "secondary" : "outline"} className="text-[10px]">
                  {pkg.isActive ? "on sale" : "withdrawn"}
                </Badge>
              </div>
              <p className="text-lg font-medium tabular-nums">{money(toNumber(pkg.price))}</p>
              {toNumber(pkg.listPrice) > 0 ? (
                <p className="text-muted-foreground text-[11px]">
                  parts {money(toNumber(pkg.listPrice))} · saves{" "}
                  {money(Math.max(toNumber(pkg.listPrice) - toNumber(pkg.price), 0))}
                </p>
              ) : null}
              <p className="text-muted-foreground text-[11px]">
                {pkg.kind.replace(/_/g, " ").toLowerCase()} · valid {pkg.validityDays} days ·{" "}
                {pkg._count.enrollments} enrolled
              </p>
              {pkg.inclusions ? (
                <p className="text-muted-foreground line-clamp-3 text-[11px]">{pkg.inclusions}</p>
              ) : null}
              {context.can("package:manage") ? (
                <PackageDialog
                  currency={currency}
                  locale={locale}
                  pkg={{
                    id: pkg.id,
                    code: pkg.code,
                    name: pkg.name,
                    kind: pkg.kind,
                    price: toNumber(pkg.price),
                    listPrice: toNumber(pkg.listPrice),
                    validityDays: pkg.validityDays,
                    inclusions: pkg.inclusions,
                    isActive: pkg.isActive,
                  }}
                />
              ) : null}
            </CardContent>
          </Card>
        ))}
        {packages.length === 0 ? (
          <Card className="md:col-span-2 xl:col-span-3">
            <CardContent className="text-muted-foreground py-10 text-center text-xs">
              No packages configured yet.
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Recent enrolments</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-1 text-left font-medium">Patient</th>
                  <th className="py-1 text-left font-medium">Package</th>
                  <th className="py-1 text-left font-medium">Window</th>
                  <th className="py-1 text-left font-medium">Invoice</th>
                  <th className="py-1 text-right font-medium">Price</th>
                  <th className="py-1 text-right font-medium">Consumed</th>
                  <th className="py-1 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {enrollments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-muted-foreground py-6 text-center">
                      Nobody is enrolled yet.
                    </td>
                  </tr>
                ) : (
                  enrollments.map((row) => (
                    <tr key={row.id}>
                      <td className="py-1">
                        <Link href={`/patients/${row.patient.id}`} className="hover:underline">
                          {row.patient.firstName} {row.patient.lastName}
                        </Link>
                        <span className="text-muted-foreground block font-mono text-[10px]">
                          {row.patient.mrn}
                        </span>
                      </td>
                      <td className="py-1">
                        {row.package.name}
                        <span className="text-muted-foreground block font-mono text-[10px]">
                          {row.package.code}
                        </span>
                      </td>
                      <td className="text-muted-foreground py-1 text-[11px]">
                        {formatDate(row.startsAt)} → {formatDate(row.endsAt)}
                      </td>
                      <td className="py-1">
                        {row.invoice ? (
                          <Link
                            href={`/billing/${row.invoice.id}`}
                            className="font-mono text-[10px] hover:underline"
                          >
                            {row.invoice.invoiceNo}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground text-[10px]">not billed</span>
                        )}
                      </td>
                      <td className="py-1 text-right tabular-nums">{money(toNumber(row.price))}</td>
                      <td className="text-muted-foreground py-1 text-right tabular-nums">
                        {money(toNumber(row.consumedAmount))}
                      </td>
                      <td className="py-1">
                        <Badge variant="outline" className="text-[10px]">
                          {row.status.toLowerCase()}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

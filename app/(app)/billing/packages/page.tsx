import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, PackageSearch } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import {
  EnrollPackageButton,
  PackageDialog,
} from "@/components/billing/price-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { listEnrollments, listPackages } from "@/lib/queries/billing"
import { listPatients } from "@/lib/queries/patients"
import { formatCurrency, formatDate } from "@/lib/format"
import { toNumber } from "@/lib/billing/money"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Packages" }
export const dynamic = "force-dynamic"

export default async function PackagesPage() {
  const context = await requirePermission("package:read", {
    nextPath: "/billing/packages",
  })

  const [packages, enrollments, patientPage] = await Promise.all([
    listPackages(context),
    listEnrollments(context),
    listPatients(context, {
      page: 1,
      pageSize: 100,
      sort: "registeredAt",
      dir: "desc",
    }),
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
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {pkg.code}
                  </p>
                </div>
                <Badge
                  variant={pkg.isActive ? "secondary" : "outline"}
                  className="text-[10px]"
                >
                  {pkg.isActive ? "on sale" : "withdrawn"}
                </Badge>
              </div>
              <p className="text-lg font-medium tabular-nums">
                {money(toNumber(pkg.price))}
              </p>
              {toNumber(pkg.listPrice) > 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  parts {money(toNumber(pkg.listPrice))} · saves{" "}
                  {money(
                    Math.max(toNumber(pkg.listPrice) - toNumber(pkg.price), 0)
                  )}
                </p>
              ) : null}
              <p className="text-[11px] text-muted-foreground">
                {pkg.kind.replace(/_/g, " ").toLowerCase()} · valid{" "}
                {pkg.validityDays} days · {pkg._count.enrollments} enrolled
              </p>
              {pkg.inclusions ? (
                <p className="line-clamp-3 text-[11px] text-muted-foreground">
                  {pkg.inclusions}
                </p>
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
            <CardContent className="py-10 text-center text-xs text-muted-foreground">
              No packages configured yet.
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">
            Recent enrolments
          </CardTitle>
        </CardHeader>
        <CardContent>
          <DataGrid
            columns={[
              { id: "patient", header: "Patient" },
              { id: "package", header: "Package", wrap: true },
              { id: "window", header: "Window" },
              { id: "invoice", header: "Invoice" },
              { id: "price", header: "Price", align: "right" },
              { id: "consumed", header: "Consumed", align: "right" },
              { id: "status", header: "Status" },
            ]}
            rows={enrollments.map((row) => ({
              id: String(row.id),
              cells: {
                patient: (
                  <>
                    <Link
                      href={`/patients/${row.patient.id}`}
                      className="hover:underline"
                    >
                      {row.patient.firstName} {row.patient.lastName}
                    </Link>
                    <span className="block font-mono text-[10px] text-muted-foreground">
                      {row.patient.mrn}
                    </span>
                  </>
                ),
                package: (
                  <>
                    {row.package.name}
                    <span className="block font-mono text-[10px] text-muted-foreground">
                      {row.package.code}
                    </span>
                  </>
                ),
                window: (
                  <>
                    {formatDate(row.startsAt)} → {formatDate(row.endsAt)}
                  </>
                ),
                invoice: (
                  <>
                    {row.invoice ? (
                      <Link
                        href={`/billing/${row.invoice.id}`}
                        className="font-mono text-[10px] hover:underline"
                      >
                        {row.invoice.invoiceNo}
                      </Link>
                    ) : (
                      <span className="text-[10px] text-muted-foreground">
                        not billed
                      </span>
                    )}
                  </>
                ),
                price: <>{money(toNumber(row.price))}</>,
                consumed: <>{money(toNumber(row.consumedAmount))}</>,
                status: (
                  <>
                    <Badge variant="outline" className="text-[10px]">
                      {row.status.toLowerCase()}
                    </Badge>
                  </>
                ),
              },
            }))}
            emptyState="Nobody is enrolled yet."
          />
        </CardContent>
      </Card>
    </div>
  )
}

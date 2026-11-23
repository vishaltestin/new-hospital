import type { Metadata } from "next"
import Link from "next/link"
import { ShieldCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { ClaimStatusBadge } from "@/components/billing/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { listClaims, listPolicies } from "@/lib/queries/billing"
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format"
import { toNumber } from "@/lib/billing/money"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Insurance & TPA" }
export const dynamic = "force-dynamic"

const SCOPES = [
  { key: "open", label: "In flight" },
  { key: "settled", label: "Settled & rejected" },
  { key: "all", label: "All claims" },
] as const

export default async function InsurancePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>
}) {
  const context = await requirePermission("insurance:read", {
    nextPath: "/insurance",
  })
  const params = await searchParams
  const scope = (SCOPES.find((item) => item.key === params.status)?.key ??
    "open") as "open" | "settled" | "all"

  const [claims, policies] = await Promise.all([
    listClaims(context, { status: scope, q: params.q }),
    listPolicies(context),
  ])

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number) => formatCurrency(value, { currency, locale })

  const claimed = claims.reduce(
    (sum, claim) => sum + toNumber(claim.claimedAmount),
    0
  )
  const approved = claims.reduce(
    (sum, claim) => sum + toNumber(claim.approvedAmount),
    0
  )
  const awaiting = claims.reduce(
    (sum, claim) => sum + claim.outstanding.outstanding,
    0
  )

  return (
    <div className="space-y-4">
      <PageHeader
        title="Insurance & TPA"
        description="Pre-auth, submission and settlement. Approving a claim moves that part of the invoice balance to the insurer."
        icon={ShieldCheck}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Billing", href: "/billing" },
          { label: "Insurance" },
        ]}
        actions={
          <Button asChild size="sm" variant="ghost">
            <Link href="/billing">Invoices</Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Claims in view"
          value={String(claims.length)}
          icon={ShieldCheck}
        />
        <StatCard label="Claimed" value={money(claimed)} />
        <StatCard label="Approved" value={money(approved)} />
        <StatCard
          label="Awaiting settlement"
          value={money(awaiting)}
          className={awaiting > 0 ? "border-amber-500/40" : undefined}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {SCOPES.map((item) => (
          <Button
            key={item.key}
            asChild
            size="xs"
            variant={item.key === scope ? "default" : "outline"}
          >
            <Link href={`/insurance?status=${item.key}`}>{item.label}</Link>
          </Button>
        ))}
        <form className="ml-auto" action="/insurance">
          <input type="hidden" name="status" value={scope} />
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Claim no, pre-auth, patient, insurer…"
            className="h-7 w-64 rounded-md border border-input bg-background px-2 text-xs"
          />
        </form>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Claims</CardTitle>
        </CardHeader>
        <CardContent>
          <DataGrid
            searchable={false}
            columns={[
              { id: "claim", header: "Claim" },
              { id: "patient", header: "Patient" },
              { id: "insurer_tpa", header: "Insurer / TPA" },
              { id: "invoice", header: "Invoice" },
              { id: "claimed", header: "Claimed", align: "right" },
              { id: "approved", header: "Approved", align: "right" },
              { id: "settled", header: "Settled", align: "right" },
              { id: "status", header: "Status" },
            ]}
            rows={claims.map((claim) => ({
              id: String(claim.id),
              className: "hover:bg-muted/40",
              cells: {
                claim: (
                  <>
                    <Link
                      href={`/insurance/${claim.id}`}
                      className="font-mono text-[11px] hover:underline"
                    >
                      {claim.claimNo}
                    </Link>
                    {claim.preAuthNo ? (
                      <span className="block text-[10px] text-muted-foreground">
                        pre-auth {claim.preAuthNo}
                      </span>
                    ) : null}
                  </>
                ),
                patient: (
                  <>
                    <Link
                      href={`/patients/${claim.patient.id}`}
                      className="hover:underline"
                    >
                      {claim.patient.firstName} {claim.patient.lastName}
                    </Link>
                    <span className="block font-mono text-[10px] text-muted-foreground">
                      {claim.patient.mrn}
                    </span>
                  </>
                ),
                insurer_tpa: (
                  <>
                    {claim.policy?.insurerName ?? "—"}
                    <span className="block text-[10px] text-muted-foreground">
                      {claim.policy?.tpaName ?? claim.policy?.policyNo ?? ""}
                    </span>
                  </>
                ),
                invoice: (
                  <>
                    {claim.invoice ? (
                      <Link
                        href={`/billing/${claim.invoice.id}`}
                        className="font-mono text-[10px] hover:underline"
                      >
                        {claim.invoice.invoiceNo}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </>
                ),
                claimed: <>{money(toNumber(claim.claimedAmount))}</>,
                approved: <>{money(toNumber(claim.approvedAmount))}</>,
                settled: (
                  <>
                    {toNumber(claim.settledAmount) > 0
                      ? money(toNumber(claim.settledAmount))
                      : "—"}
                  </>
                ),
                status: (
                  <>
                    <ClaimStatusBadge status={claim.status} />
                    <span className="block text-[10px] text-muted-foreground">
                      {formatDateTime(claim.createdAt)}
                    </span>
                  </>
                ),
              },
            }))}
            emptyState="No claims here. Raise one from an invoice."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">
            Policies on file
          </CardTitle>
        </CardHeader>
        <CardContent>
          <DataGrid
            searchable={false}
            columns={[
              { id: "policy", header: "Policy" },
              { id: "patient", header: "Patient" },
              { id: "insurer", header: "Insurer" },
              { id: "validity", header: "Validity" },
              { id: "sum_insured", header: "Sum insured", align: "right" },
              { id: "co_pay", header: "Co-pay", align: "right" },
              { id: "status", header: "Status" },
            ]}
            rows={policies.map((policy) => ({
              id: String(policy.id),
              cells: {
                policy: <>{policy.policyNo}</>,
                patient: (
                  <>
                    {policy.patient.firstName} {policy.patient.lastName}
                    <span className="block font-mono text-[10px] text-muted-foreground">
                      {policy.patient.mrn}
                    </span>
                  </>
                ),
                insurer: (
                  <>
                    {policy.insurerName}
                    <span className="block text-[10px] text-muted-foreground">
                      {policy.tpaName ?? ""}
                    </span>
                  </>
                ),
                validity: (
                  <>
                    {formatDate(policy.validFrom)} →{" "}
                    {formatDate(policy.validTo)}
                  </>
                ),
                sum_insured: <>{money(toNumber(policy.sumInsured))}</>,
                co_pay: <>{toNumber(policy.copayPercent)}%</>,
                status: <>{policy.status.toLowerCase()}</>,
              },
            }))}
            emptyState="No policies recorded. Add one from a patient page."
          />
        </CardContent>
      </Card>
    </div>
  )
}

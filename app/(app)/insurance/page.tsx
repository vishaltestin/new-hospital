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
  const context = await requirePermission("insurance:read", { nextPath: "/insurance" })
  const params = await searchParams
  const scope = (SCOPES.find((item) => item.key === params.status)?.key ?? "open") as
    | "open"
    | "settled"
    | "all"

  const [claims, policies] = await Promise.all([
    listClaims(context, { status: scope, q: params.q }),
    listPolicies(context),
  ])

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number) => formatCurrency(value, { currency, locale })

  const claimed = claims.reduce((sum, claim) => sum + toNumber(claim.claimedAmount), 0)
  const approved = claims.reduce((sum, claim) => sum + toNumber(claim.approvedAmount), 0)
  const awaiting = claims.reduce((sum, claim) => sum + claim.outstanding.outstanding, 0)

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
        <StatCard label="Claims in view" value={String(claims.length)} icon={ShieldCheck} />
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
            className="border-input bg-background h-7 w-64 rounded-md border px-2 text-xs"
          />
        </form>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Claims</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-1.5 text-left font-medium">Claim</th>
                  <th className="py-1.5 text-left font-medium">Patient</th>
                  <th className="py-1.5 text-left font-medium">Insurer / TPA</th>
                  <th className="py-1.5 text-left font-medium">Invoice</th>
                  <th className="py-1.5 text-right font-medium">Claimed</th>
                  <th className="py-1.5 text-right font-medium">Approved</th>
                  <th className="py-1.5 text-right font-medium">Settled</th>
                  <th className="py-1.5 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {claims.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-muted-foreground py-10 text-center">
                      No claims here. Raise one from an invoice.
                    </td>
                  </tr>
                ) : (
                  claims.map((claim) => (
                    <tr key={claim.id} className="hover:bg-muted/40">
                      <td className="py-1.5">
                        <Link
                          href={`/insurance/${claim.id}`}
                          className="font-mono text-[11px] hover:underline"
                        >
                          {claim.claimNo}
                        </Link>
                        {claim.preAuthNo ? (
                          <span className="text-muted-foreground block text-[10px]">
                            pre-auth {claim.preAuthNo}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-1.5">
                        <Link href={`/patients/${claim.patient.id}`} className="hover:underline">
                          {claim.patient.firstName} {claim.patient.lastName}
                        </Link>
                        <span className="text-muted-foreground block font-mono text-[10px]">
                          {claim.patient.mrn}
                        </span>
                      </td>
                      <td className="py-1.5">
                        {claim.policy?.insurerName ?? "—"}
                        <span className="text-muted-foreground block text-[10px]">
                          {claim.policy?.tpaName ?? claim.policy?.policyNo ?? ""}
                        </span>
                      </td>
                      <td className="py-1.5">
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
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        {money(toNumber(claim.claimedAmount))}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        {money(toNumber(claim.approvedAmount))}
                      </td>
                      <td className="text-muted-foreground py-1.5 text-right tabular-nums">
                        {toNumber(claim.settledAmount) > 0 ? money(toNumber(claim.settledAmount)) : "—"}
                      </td>
                      <td className="py-1.5">
                        <ClaimStatusBadge status={claim.status} />
                        <span className="text-muted-foreground block text-[10px]">
                          {formatDateTime(claim.createdAt)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Policies on file</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-1.5 text-left font-medium">Policy</th>
                  <th className="py-1.5 text-left font-medium">Patient</th>
                  <th className="py-1.5 text-left font-medium">Insurer</th>
                  <th className="py-1.5 text-left font-medium">Validity</th>
                  <th className="py-1.5 text-right font-medium">Sum insured</th>
                  <th className="py-1.5 text-right font-medium">Co-pay</th>
                  <th className="py-1.5 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {policies.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-muted-foreground py-6 text-center">
                      No policies recorded. Add one from a patient page.
                    </td>
                  </tr>
                ) : (
                  policies.map((policy) => (
                    <tr key={policy.id}>
                      <td className="py-1.5 font-mono text-[10px]">{policy.policyNo}</td>
                      <td className="py-1.5">
                        {policy.patient.firstName} {policy.patient.lastName}
                        <span className="text-muted-foreground block font-mono text-[10px]">
                          {policy.patient.mrn}
                        </span>
                      </td>
                      <td className="py-1.5">
                        {policy.insurerName}
                        <span className="text-muted-foreground block text-[10px]">
                          {policy.tpaName ?? ""}
                        </span>
                      </td>
                      <td className="text-muted-foreground py-1.5 text-[11px]">
                        {formatDate(policy.validFrom)} → {formatDate(policy.validTo)}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        {money(toNumber(policy.sumInsured))}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        {toNumber(policy.copayPercent)}%
                      </td>
                      <td className="py-1.5 text-[11px]">{policy.status.toLowerCase()}</td>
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

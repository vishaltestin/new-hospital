import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ShieldCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { ClaimStatusBadge, InvoiceStatusBadge } from "@/components/billing/status-badges"
import { DecideClaimButton } from "@/components/billing/claim-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { getClaim } from "@/lib/queries/billing"
import { logPhiView } from "@/lib/audit/phi"
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format"
import { toNumber } from "@/lib/billing/money"

export const metadata: Metadata = { title: "Insurance claim" }
export const dynamic = "force-dynamic"

export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePermission("insurance:read", { nextPath: "/insurance" })
  const { id } = await params
  const claim = await getClaim(context, id)
  if (!claim) notFound()

  await logPhiView(context, {
    patientId: claim.patient.id,
    entityLabel: `claim ${claim.claimNo}`,
    path: `/insurance/${claim.id}`,
  })

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const money = (value: number | string | { toString(): string }) =>
    formatCurrency(toNumber(value), { currency, locale })

  const claimed = toNumber(claim.claimedAmount)
  const approved = toNumber(claim.approvedAmount)
  const settled = toNumber(claim.settledAmount)
  const tds = toNumber(claim.tdsAmount)
  const patientShare = Math.max(
    0,
    (claim.invoice ? toNumber(claim.invoice.totalAmount) : claimed) - approved
  )

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Claim ${claim.claimNo}`}
        description={`${claim.patient.firstName} ${claim.patient.lastName} · ${claim.patient.mrn}${
          claim.policy ? ` · ${claim.policy.insurerName}` : ""
        }`}
        icon={ShieldCheck}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Insurance", href: "/insurance" },
          { label: claim.claimNo },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="ghost">
              <Link href="/insurance">
                <ArrowLeft /> Claims
              </Link>
            </Button>
            {context.can("insurance:approve") ? (
              <DecideClaimButton
                claimId={claim.id}
                claimedAmount={claimed}
                status={claim.status}
                canApprove={context.can("insurance:approve")}
                currency={currency}
                locale={locale}
              />
            ) : null}
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Money</CardTitle>
              <ClaimStatusBadge status={claim.status} />
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <Line label="Claimed" value={money(claimed)} />
              <Line label="Approved" value={money(approved)} />
              <Line label="Settled" value={money(settled)} muted />
              <Line label="TDS withheld" value={money(tds)} muted />
              <Line label="Outstanding from insurer" value={money(claim.outstanding.outstanding)} strong />
              <Line label="Patient share" value={money(patientShare)} muted />
              {toNumber(claim.preAuthAmount) > 0 ? (
                <Line label="Pre-auth amount" value={money(claim.preAuthAmount)} muted />
              ) : null}
            </CardContent>
          </Card>

          {claim.invoice ? (
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Invoice{" "}
                  <Link href={`/billing/${claim.invoice.id}`} className="font-mono text-[11px] hover:underline">
                    {claim.invoice.invoiceNo}
                  </Link>
                </CardTitle>
                <InvoiceStatusBadge status={claim.invoice.status} />
              </CardHeader>
              <CardContent className="space-y-1">
                {claim.invoice.items.map((item) => (
                  <p key={item.id} className="flex justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">{item.description}</span>
                    <span className="tabular-nums">{money(item.lineTotal)}</span>
                  </p>
                ))}
                <div className="mt-2 space-y-1 border-t pt-2">
                  <Line label="Invoice total" value={money(claim.invoice.totalAmount)} strong />
                  <Line label="Insurer share on invoice" value={money(claim.invoice.insuranceAmount)} muted />
                  <Line label="Patient balance" value={money(claim.invoice.balanceAmount)} />
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="text-muted-foreground py-6 text-center text-xs">
                This claim is not attached to an invoice yet.
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">History</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground space-y-1 text-[11px]">
              <p>Created {formatDateTime(claim.createdAt)}</p>
              <p>{claim.createdBy ? `by ${claim.createdBy.name}` : "—"}</p>
              {claim.submittedAt ? <p>Submitted {formatDateTime(claim.submittedAt)}</p> : null}
              {claim.approvedAt ? <p>Decided {formatDateTime(claim.approvedAt)}</p> : null}
              {claim.approvedBy ? <p>Decided by {claim.approvedBy.name}</p> : null}
              {claim.settledAt ? <p>Settled {formatDateTime(claim.settledAt)}</p> : null}
              {claim.rejectionReason ? (
                <p className="text-destructive">Rejected: {claim.rejectionReason}</p>
              ) : null}
              {claim.notes ? <p>Note: {claim.notes}</p> : null}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              <Link href={`/patients/${claim.patient.id}`} className="font-medium hover:underline">
                {claim.patient.firstName} {claim.patient.lastName}
              </Link>
              <p className="text-muted-foreground font-mono text-[10px]">{claim.patient.mrn}</p>
            </CardContent>
          </Card>

          {claim.policy ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Policy</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-xs">
                <p className="font-mono text-[11px]">{claim.policy.policyNo}</p>
                <p>{claim.policy.insurerName}</p>
                {claim.policy.tpaName ? (
                  <p className="text-muted-foreground">TPA {claim.policy.tpaName}</p>
                ) : null}
                <p className="text-muted-foreground text-[11px]">
                  Valid {formatDate(claim.policy.validFrom)} → {formatDate(claim.policy.validTo)}
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Sum insured</span>
                  <span className="tabular-nums">{money(claim.policy.sumInsured)}</span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Co-pay</span>
                  <span className="tabular-nums">{toNumber(claim.policy.copayPercent)}%</span>
                </p>
                {claim.preAuthNo ? (
                  <p className="text-muted-foreground">Pre-auth {claim.preAuthNo}</p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function Line({
  label,
  value,
  strong,
  muted,
}: {
  label: string
  value: string
  strong?: boolean
  muted?: boolean
}) {
  return (
    <p className="flex items-baseline justify-between gap-2">
      <span className={muted ? "text-muted-foreground" : ""}>{label}</span>
      <span className={`tabular-nums ${strong ? "text-sm font-medium" : ""}`}>{value}</span>
    </p>
  )
}

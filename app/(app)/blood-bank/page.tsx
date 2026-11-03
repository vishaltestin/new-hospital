import type { Metadata } from "next"
import Link from "next/link"
import { Droplets, Siren, TestTube, Users } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import {
  BloodGroupTag,
  TransfusionStatusBadge,
  UrgencyBadge,
} from "@/components/pharmacy/status-badges"
import { NewTransfusionRequestDialog } from "@/components/bloodbank/bloodbank-forms"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getBloodBankStats,
  getBloodInventory,
  listTransfusionRequests,
} from "@/lib/queries/bloodbank"
import { formatRelative } from "@/lib/format"
import { BLOOD_COMPONENT_LABELS } from "@/lib/validation/pharmacy"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Blood bank" }
export const dynamic = "force-dynamic"

const GROUP_LABELS: Record<string, string> = {
  O_POSITIVE: "O+",
  O_NEGATIVE: "O−",
  A_POSITIVE: "A+",
  A_NEGATIVE: "A−",
  B_POSITIVE: "B+",
  B_NEGATIVE: "B−",
  AB_POSITIVE: "AB+",
  AB_NEGATIVE: "AB−",
}

export default async function BloodBankPage() {
  const context = await requirePermission("bloodbank:read", { nextPath: "/blood-bank" })

  const [requests, inventory, stats] = await Promise.all([
    listTransfusionRequests(context, { status: "open" }),
    getBloodInventory(context),
    getBloodBankStats(context),
  ])

  const emergency = requests.filter((request) => request.urgency === "EMERGENCY").length

  return (
    <div className="space-y-4">
      <PageHeader
        title="Blood bank"
        description="Requests to crossmatch, stock by group and component, and the units on the shelf."
        icon={Droplets}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Blood bank" },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/blood-bank/units">
                <TestTube /> Units & donors
              </Link>
            </Button>
            <NewTransfusionRequestDialog />
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Open requests"
          value={stats.openRequests}
          hint={emergency > 0 ? `${emergency} emergency` : "routine and urgent"}
          icon={Siren}
          className={emergency > 0 ? "border-destructive/50" : undefined}
        />
        <StatCard label="Units available" value={stats.available} hint={`${stats.expiringSoon} expiring ≤ 7 days`} icon={Droplets} />
        <StatCard label="Issued today" value={stats.issuedToday} icon={TestTube} />
        <StatCard label="Donors on file" value={stats.donors} icon={Users} />
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-medium">Available stock</h2>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Group</th>
                {inventory.components.map((component) => (
                  <th key={component} className="px-3 py-2 text-center font-medium">
                    {BLOOD_COMPONENT_LABELS[component as keyof typeof BLOOD_COMPONENT_LABELS]}
                  </th>
                ))}
                <th className="px-3 py-2 text-center font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {inventory.table.map((row) => (
                <tr key={row.bloodGroup}>
                  <td className="px-3 py-2 font-medium">{GROUP_LABELS[row.bloodGroup]}</td>
                  {row.cells.map((cell) => (
                    <td
                      key={cell.component}
                      className={cn(
                        "px-3 py-2 text-center tabular-nums",
                        cell.available === 0 && "text-muted-foreground",
                        cell.available > 0 && cell.expiringSoon > 0 && "text-amber-700 dark:text-amber-400"
                      )}
                      title={cell.expiringSoon > 0 ? `${cell.expiringSoon} expiring soon` : undefined}
                    >
                      {cell.available}
                      {cell.expiringSoon > 0 ? "*" : ""}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-center font-medium tabular-nums">{row.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground text-[11px]">
          * at least one unit expires within 7 days. Only screen-negative, unexpired units are counted.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium">Open requests</h2>
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Request</th>
                <th className="px-3 py-2 text-left font-medium">Patient</th>
                <th className="px-3 py-2 text-left font-medium">Needs</th>
                <th className="px-3 py-2 text-left font-medium">Units</th>
                <th className="px-3 py-2 text-left font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Raised</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-muted-foreground px-3 py-10 text-center">
                    No open requests.
                  </td>
                </tr>
              ) : (
                requests.map((request) => {
                  const released = request.crossmatches.filter(
                    (crossmatch) => crossmatch.status === "RELEASED"
                  ).length
                  return (
                    <tr key={request.id} className="hover:bg-muted/40">
                      <td className="px-3 py-2">
                        <Link
                          href={`/blood-bank/${request.id}`}
                          className="font-mono text-[11px] hover:underline"
                        >
                          {request.requestNo}
                        </Link>
                        <div className="mt-0.5">
                          <UrgencyBadge urgency={request.urgency} />
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <Link
                          href={`/patients/${request.patient.id}`}
                          className="hover:underline"
                        >
                          {request.patient.firstName} {request.patient.lastName}
                        </Link>
                        <p className="text-muted-foreground font-mono text-[10px]">
                          {request.patient.mrn}
                        </p>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <BloodGroupTag group={request.bloodGroup} />
                          <span>
                            {BLOOD_COMPONENT_LABELS[
                              request.component as keyof typeof BLOOD_COMPONENT_LABELS
                            ] ?? request.component}
                          </span>
                        </div>
                        {request.indication ? (
                          <p className="text-muted-foreground mt-0.5 line-clamp-1 max-w-64 text-[10px]">
                            {request.indication}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {released}/{request.unitsRequested}
                        <span className="text-muted-foreground block text-[10px]">
                          {request.crossmatches.length} crossmatched
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <TransfusionStatusBadge status={request.status} />
                      </td>
                      <td className="text-muted-foreground px-3 py-2 text-right text-[10px]">
                        {formatRelative(request.requestedAt)}
                        <span className="block">{request.requestedBy?.name ?? "—"}</span>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

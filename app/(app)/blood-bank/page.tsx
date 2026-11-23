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
import { DataGrid } from "@/components/data-grid"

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
  const context = await requirePermission("bloodbank:read", {
    nextPath: "/blood-bank",
  })

  const [requests, inventory, stats] = await Promise.all([
    listTransfusionRequests(context, { status: "open" }),
    getBloodInventory(context),
    getBloodBankStats(context),
  ])

  const emergency = requests.filter(
    (request) => request.urgency === "EMERGENCY"
  ).length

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
        <StatCard
          label="Units available"
          value={stats.available}
          hint={`${stats.expiringSoon} expiring ≤ 7 days`}
          icon={Droplets}
        />
        <StatCard
          label="Issued today"
          value={stats.issuedToday}
          icon={TestTube}
        />
        <StatCard label="Donors on file" value={stats.donors} icon={Users} />
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-medium">Available stock</h2>
        <DataGrid
          columns={[
            { id: "group", header: "Group" },
            ...inventory.components.map((component) => ({
              id: component,
              header:
                BLOOD_COMPONENT_LABELS[
                  component as keyof typeof BLOOD_COMPONENT_LABELS
                ],
              align: "center" as const,
            })),
            { id: "total", header: "Total", align: "center" as const },
          ]}
          rows={inventory.table.map((row) => ({
            id: row.bloodGroup,
            cells: {
              group: (
                <span className="font-medium">
                  {GROUP_LABELS[row.bloodGroup]}
                </span>
              ),
              ...Object.fromEntries(
                row.cells.map((cell) => [
                  cell.component,
                  <span
                    key={cell.component}
                    className={cn(
                      "tabular-nums",
                      cell.available === 0 && "text-muted-foreground",
                      cell.available > 0 &&
                        cell.expiringSoon > 0 &&
                        "text-amber-700 dark:text-amber-400"
                    )}
                    title={
                      cell.expiringSoon > 0
                        ? `${cell.expiringSoon} expiring soon`
                        : undefined
                    }
                  >
                    {cell.available}
                    {cell.expiringSoon > 0 ? "*" : ""}
                  </span>,
                ])
              ),
              total: <>{row.total}</>,
            },
          }))}
          searchable={false}
        />
        <p className="text-[11px] text-muted-foreground">
          * at least one unit expires within 7 days. Only screen-negative,
          unexpired units are counted.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium">Open requests</h2>
        <DataGrid
          columns={[
            { id: "request", header: "Request" },
            { id: "patient", header: "Patient" },
            { id: "needs", header: "Needs", wrap: true },
            { id: "units", header: "Units" },
            { id: "status", header: "Status" },
            { id: "raised", header: "Raised", align: "right" },
          ]}
          rows={requests.map((request) => {
            const released = request.crossmatches.filter(
              (crossmatch) => crossmatch.status === "RELEASED"
            ).length
            return {
              id: String(request.id),
              className: "hover:bg-muted/40",
              cells: {
                request: (
                  <>
                    <Link
                      href={`/blood-bank/${request.id}`}
                      className="font-mono text-[11px] hover:underline"
                    >
                      {request.requestNo}
                    </Link>
                    <div className="mt-0.5">
                      <UrgencyBadge urgency={request.urgency} />
                    </div>
                  </>
                ),
                patient: (
                  <>
                    <Link
                      href={`/patients/${request.patient.id}`}
                      className="hover:underline"
                    >
                      {request.patient.firstName} {request.patient.lastName}
                    </Link>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      {request.patient.mrn}
                    </p>
                  </>
                ),
                needs: (
                  <>
                    <div className="flex items-center gap-1.5">
                      <BloodGroupTag group={request.bloodGroup} />
                      <span>
                        {BLOOD_COMPONENT_LABELS[
                          request.component as keyof typeof BLOOD_COMPONENT_LABELS
                        ] ?? request.component}
                      </span>
                    </div>
                    {request.indication ? (
                      <p className="mt-0.5 line-clamp-1 max-w-64 text-[10px] text-muted-foreground">
                        {request.indication}
                      </p>
                    ) : null}
                  </>
                ),
                units: (
                  <>
                    {released}/{request.unitsRequested}
                    <span className="block text-[10px] text-muted-foreground">
                      {request.crossmatches.length} crossmatched
                    </span>
                  </>
                ),
                status: (
                  <>
                    <TransfusionStatusBadge status={request.status} />
                  </>
                ),
                raised: (
                  <>
                    {formatRelative(request.requestedAt)}
                    <span className="block">
                      {request.requestedBy?.name ?? "—"}
                    </span>
                  </>
                ),
              },
            }
          })}
          emptyState="No open requests."
        />
      </section>
    </div>
  )
}

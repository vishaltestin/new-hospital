import type { Metadata } from "next"
import { AlertTriangle, CalendarClock, Gauge, Wrench } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  AssetDialog,
  MaintenanceActions,
  RaisePreventiveButton,
  ReportIssueDialog,
} from "@/components/operations/maintenance-forms"
import {
  AssetStatusBadge,
  MaintenanceStatusBadge,
  PriorityBadge,
} from "@/components/operations/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getMaintenanceQueue,
  getMaintenanceSummary,
  listAssetOptions,
  listAssets,
  listMaintenanceRequests,
  listMaintenanceStaff,
  listMaintenanceWards,
  listServiceDue,
} from "@/lib/queries/maintenance"
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  titleCase,
} from "@/lib/format"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Maintenance" }
export const dynamic = "force-dynamic"

export default async function MaintenancePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; category?: string }>
}) {
  const context = await requirePermission("maintenance:read", {
    nextPath: "/maintenance",
  })
  const params = await searchParams

  const [
    summary,
    queue,
    requests,
    assets,
    serviceDue,
    assetOptions,
    wards,
    staff,
  ] = await Promise.all([
    getMaintenanceSummary(context),
    getMaintenanceQueue(context),
    listMaintenanceRequests(context, { status: params.status }),
    listAssets(context, { category: params.category }),
    listServiceDue(context, 60),
    listAssetOptions(context),
    listMaintenanceWards(context),
    listMaintenanceStaff(context),
  ])

  const canManage = context.can("maintenance:manage")
  const wardOptions = wards.map((ward) => ({ id: ward.id, label: ward.name }))
  const staffOptions = staff.map((person) => ({
    id: person.id,
    label: person.designation
      ? `${person.name} — ${person.designation}`
      : person.name,
  }))

  return (
    <div className="space-y-4">
      <PageHeader
        title="Maintenance"
        description="The asset register, the faults on it, and the preventive visits that keep machines in service."
        icon={Wrench}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Maintenance" },
        ]}
        actions={
          <>
            {canManage ? <RaisePreventiveButton /> : null}
            {canManage ? <AssetDialog wards={wardOptions} /> : null}
            {canManage ? (
              <ReportIssueDialog
                assets={assetOptions.map((asset) => ({
                  id: asset.id,
                  label: asset.label,
                }))}
                wards={wardOptions}
                staff={staffOptions}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Open jobs"
          value={summary.open}
          icon={Wrench}
          hint={`${summary.urgent} urgent · ${summary.preventive} preventive`}
        />
        <StatCard
          label="Machines down"
          value={summary.down}
          icon={AlertTriangle}
          hint={`${summary.inService} of ${summary.assets} in service`}
        />
        <StatCard
          label="Service due (30 d)"
          value={summary.serviceDueSoon}
          icon={CalendarClock}
          hint={`${summary.serviceDue} already overdue`}
        />
        <StatCard
          label="Average downtime"
          value={`${summary.avgDowntime} min`}
          icon={Gauge}
          hint={`${summary.resolvedThisWeek} resolved this week`}
        />
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm">Work queue</CardTitle>
          <span className="text-[11px] text-muted-foreground">
            urgent first, then oldest reported
          </span>
        </CardHeader>
        <CardContent className="p-0">
          {queue.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              No open maintenance work. Machines are all in service.
            </p>
          ) : (
            <DataGrid
              bare
              columns={[
                { id: "job", header: "Job", wrap: true },
                { id: "asset_place", header: "Asset / place", wrap: true },
                { id: "kind", header: "Kind" },
                { id: "priority", header: "Priority" },
                { id: "status", header: "Status" },
                { id: "action", header: "Action", align: "right" },
              ]}
              rows={queue.map((request) => ({
                id: String(request.id),
                cells: {
                  job: (
                    <>
                      <p className="text-sm font-medium">{request.title}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {request.requestNo} ·{" "}
                        {formatDateTime(request.createdAt)}
                      </p>
                    </>
                  ),
                  asset_place: (
                    <>
                      {request.asset ? (
                        <>
                          <p>{request.asset.name}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {request.asset.code}
                          </p>
                        </>
                      ) : (
                        <p>
                          {request.ward?.name ?? request.location ?? "Facility"}
                        </p>
                      )}
                    </>
                  ),
                  kind: <>{titleCase(request.kind)}</>,
                  priority: (
                    <>
                      <PriorityBadge value={request.priority} />
                    </>
                  ),
                  status: (
                    <>
                      <MaintenanceStatusBadge value={request.status} />
                    </>
                  ),
                  action: (
                    <>
                      {canManage ? (
                        <MaintenanceActions
                          requestId={request.id}
                          status={request.status}
                        />
                      ) : null}
                    </>
                  ),
                },
              }))}
            />
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm">Asset register</CardTitle>
            <form className="flex items-center gap-2" action="/maintenance">
              <select
                name="category"
                defaultValue={params.category ?? ""}
                className="h-7 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="">All categories</option>
                {[
                  "EQUIPMENT",
                  "BIOMEDICAL",
                  "FURNITURE",
                  "ELECTRICAL",
                  "HVAC",
                  "IT",
                  "VEHICLE",
                  "OTHER",
                ].map((category) => (
                  <option key={category} value={category}>
                    {titleCase(category)}
                  </option>
                ))}
              </select>
              <Button type="submit" size="xs" variant="outline">
                Filter
              </Button>
            </form>
          </CardHeader>
          <CardContent className="p-0">
            {assets.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                No assets registered yet.
              </p>
            ) : (
              <DataGrid
                bare
                columns={[
                  { id: "asset", header: "Asset", wrap: true },
                  {
                    id: "location",
                    header: "Location",
                    wrap: true,
                    hideBelow: "2xl",
                  },
                  { id: "status", header: "Status" },
                  { id: "next_service", header: "Next service", wrap: true },
                  { id: "cost", header: "Cost", align: "right" },
                ]}
                rows={assets.slice(0, 15).map((asset) => ({
                  id: String(asset.id),
                  cells: {
                    asset: (
                      <>
                        <p className="text-sm">{asset.name}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {asset.code}
                          {asset.serialNo ? ` · ${asset.serialNo}` : ""}
                        </p>
                      </>
                    ),
                    location: <>{asset.ward?.name ?? asset.location ?? "—"}</>,
                    status: (
                      <>
                        <AssetStatusBadge value={asset.status} />
                      </>
                    ),
                    next_service: (
                      <>
                        {asset.nextServiceDue
                          ? formatDate(asset.nextServiceDue)
                          : "break-down only"}
                      </>
                    ),
                    cost: <>{formatCurrency(Number(asset.cost))}</>,
                  },
                }))}
              />
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Preventive work due</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {serviceDue.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  Nothing falls due in the next 60 days.
                </p>
              ) : (
                <div className="divide-y">
                  {serviceDue.slice(0, 8).map((asset) => (
                    <div
                      key={asset.id}
                      className="flex items-center justify-between px-4 py-2"
                    >
                      <div>
                        <p className="text-sm">{asset.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {asset.code} ·{" "}
                          {asset.ward?.name ?? asset.location ?? "facility"}
                        </p>
                      </div>
                      <span
                        className={
                          asset.overdue
                            ? "text-[11px] text-destructive"
                            : "text-[11px] text-muted-foreground"
                        }
                      >
                        {asset.overdue
                          ? `${Math.abs(asset.daysLeft ?? 0)} d overdue`
                          : `in ${asset.daysLeft} d`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Recently closed</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {requests.filter((request) => request.resolvedAt).length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  No resolved jobs yet.
                </p>
              ) : (
                <div className="divide-y">
                  {requests
                    .filter((request) => request.resolvedAt)
                    .slice(0, 6)
                    .map((request) => (
                      <div key={request.id} className="px-4 py-2">
                        <p className="text-sm">{request.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {request.requestNo} · resolved{" "}
                          {formatDateTime(request.resolvedAt)}
                          {request.downtimeMinutes !== null
                            ? ` · ${request.downtimeMinutes} min down`
                            : ""}
                          {Number(request.cost) > 0
                            ? ` · ${formatCurrency(Number(request.cost))}`
                            : ""}
                        </p>
                      </div>
                    ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Estate value on the register: {formatCurrency(summary.estateValue)}{" "}
        across {summary.assets} assets.
      </p>
    </div>
  )
}

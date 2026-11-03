import type { Metadata } from "next"
import Link from "next/link"
import { CheckCircle2, CircleDashed, Download, Plug, TriangleAlert } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermission } from "@/lib/rbac/guard"
import { getIntegrationOverview } from "@/lib/queries/integrations"
import { formatDateTime, formatNumber } from "@/lib/format"

export const metadata: Metadata = { title: "Integrations" }
export const dynamic = "force-dynamic"

const CATEGORY_LABEL: Record<string, string> = {
  MESSAGING: "Messaging",
  PAYMENTS: "Payments",
  INTEROPERABILITY: "Interoperability",
  ACCOUNTING: "Accounting",
}

const STATUS_META = {
  configured: {
    label: "Configured",
    icon: CheckCircle2,
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  },
  partial: {
    label: "Partly configured",
    icon: TriangleAlert,
    className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  },
  awaiting: {
    label: "Awaiting credentials",
    icon: CircleDashed,
    className: "border-border bg-muted text-muted-foreground",
  },
} as const

export default async function IntegrationsPage() {
  const context = await requirePermission("integration:read", { nextPath: "/admin/integrations" })
  const overview = await getIntegrationOverview(context)

  return (
    <div className="space-y-4">
      <PageHeader
        title="Integrations"
        description="The hospital's outbound connections, what each one needs, and what has actually been sent."
        icon={Plug}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Administration" },
          { label: "Integrations" },
        ]}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Channels configured</p>
            <p className="text-2xl font-semibold">
              {overview.channels.configured}
              <span className="text-sm font-normal text-muted-foreground">
                {" "}
                / {overview.channels.rows.length}
              </span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Notifications raised (30 days)</p>
            <p className="text-2xl font-semibold">{formatNumber(overview.notificationsLast30Days)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Sitting unread in bells</p>
            <p className="text-2xl font-semibold">{formatNumber(overview.unread)}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {overview.channels.rows.map((integration) => {
          const meta = STATUS_META[integration.status]
          const Icon = meta.icon
          return (
            <Card key={integration.key}>
              <CardHeader className="gap-1 pb-2">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base">{integration.name}</CardTitle>
                  <Badge variant="outline" className={meta.className}>
                    <Icon className="size-3" /> {meta.label}
                  </Badge>
                </div>
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  {CATEGORY_LABEL[integration.category]}
                </p>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <p className="text-sm text-muted-foreground">{integration.summary}</p>
                <p className="text-muted-foreground">
                  Lands in: <span className="text-foreground">{integration.touches}</span>
                </p>
                <div className="rounded-md border bg-muted/40 p-2 font-mono text-[11px]">
                  {integration.envVars.map((name) => (
                    <p key={name} className="flex items-center justify-between gap-2">
                      <span>{name}</span>
                      <span
                        className={
                          integration.status === "configured"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-muted-foreground"
                        }
                      >
                        {integration.status === "awaiting" ? "missing" : "checked at boot"}
                      </span>
                    </p>
                  ))}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Notification volume — 30 days</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-sm">
            {overview.notificationVolume.length === 0 ? (
              <p className="text-muted-foreground">Nothing has been raised in the last 30 days.</p>
            ) : (
              overview.notificationVolume.map((row) => (
                <div key={row.type} className="flex items-center justify-between">
                  <span className="text-muted-foreground">{row.type.toLowerCase()}</span>
                  <span className="tabular-nums">{formatNumber(row.count)}</span>
                </div>
              ))
            )}
            <p className="pt-2 text-xs text-muted-foreground">
              Notifications are written inside the transaction that caused them, so a rolled-back
              approval never rings a bell.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Outbound surface today</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="rounded-md border p-2">
              <p className="font-mono text-[11px]">GET /api/reports/&lt;key&gt;?from&amp;to</p>
              <p className="text-muted-foreground">
                CSV export. Session + <code>report:export</code> required; every call is audited.
              </p>
            </div>
            <div className="rounded-md border p-2">
              <p className="font-mono text-[11px]">Notifications bell</p>
              <p className="text-muted-foreground">
                In-app only. Email sending is{" "}
                <span className="font-medium text-foreground">
                  {overview.emailEnabled ? "enabled" : "disabled"}
                </span>{" "}
                ({overview.emailEnabledLabel}), and every external channel above is a no-op until
                its credentials exist.
              </p>
            </div>
            <div>
              <p className="mb-1 font-medium">Recent report exports</p>
              {overview.recentExports.length === 0 ? (
                <p className="text-muted-foreground">No exports in the last 30 days.</p>
              ) : (
                <ul className="space-y-1">
                  {overview.recentExports.map((entry) => (
                    <li key={entry.id} className="text-muted-foreground">
                      <span className="text-foreground">{entry.actorName}</span> ·{" "}
                      {entry.summary} · {formatDateTime(entry.createdAt)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Link
              href="/admin/audit?action=EXPORT"
              className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
            >
              <Download className="size-3" /> Full audit trail
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

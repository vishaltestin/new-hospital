import type { Metadata } from "next"
import Link from "next/link"
import { Bell } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { Card, CardContent } from "@/components/ui/card"
import {
  NotificationList,
  NotificationToolbar,
} from "@/components/notifications/notification-list"
import { requireSession } from "@/lib/rbac/guard"
import { listNotifications, type NotificationFilter } from "@/lib/queries/notifications"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Notifications" }
export const dynamic = "force-dynamic"

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  // A notification is personal, not permissioned: every signed-in person has a
  // bell, and every query below is scoped to their own `userId`.
  const context = await requireSession("/notifications")
  const params = await searchParams
  const filter: NotificationFilter = params.filter === "unread" ? "unread" : "all"

  const { items, unread, total } = await listNotifications(context, { filter })

  return (
    <div className="space-y-4">
      <PageHeader
        title="Notifications"
        description="Approvals waiting on you, alerts that fired, and the work assigned to your role."
        icon={Bell}
        breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Notifications" }]}
        actions={<NotificationToolbar unread={unread} read={total - unread} />}
      />

      <div className="flex items-center gap-1">
        {(
          [
            { key: "all", label: `All (${total})` },
            { key: "unread", label: `Unread (${unread})` },
          ] as const
        ).map((tab) => (
          <Link
            key={tab.key}
            href={tab.key === "all" ? "/notifications" : "/notifications?filter=unread"}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm transition-colors",
              filter === tab.key
                ? "bg-primary/10 font-medium text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {items.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center">
            <Bell className="mx-auto mb-2 size-6 text-muted-foreground" />
            <p className="text-sm font-medium">
              {filter === "unread" ? "Nothing unread" : "No notifications yet"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              When a leave request, a stock shortfall or a critical lab result needs your attention,
              it appears here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <NotificationList items={items} />
      )}
    </div>
  )
}

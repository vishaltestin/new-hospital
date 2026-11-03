import type { Metadata } from "next"
import Link from "next/link"
import { Bell } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import {
  NotificationList,
  NotificationToolbar,
} from "@/components/notifications/notification-list"
import { requirePermission } from "@/lib/rbac/guard"
import { listNotifications, type NotificationFilter } from "@/lib/queries/notifications"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "My notifications" }
export const dynamic = "force-dynamic"

export default async function PortalNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const context = await requirePermission("portal:access", { nextPath: "/portal/notifications" })
  const params = await searchParams
  const filter: NotificationFilter = params.filter === "unread" ? "unread" : "all"

  const { items, unread, total } = await listNotifications(context, { filter })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            Appointment reminders and messages from the hospital.
          </p>
        </div>
        <NotificationToolbar unread={unread} read={total - unread} />
      </div>

      <div className="flex items-center gap-1">
        {(
          [
            { key: "all", label: `All (${total})` },
            { key: "unread", label: `Unread (${unread})` },
          ] as const
        ).map((tab) => (
          <Link
            key={tab.key}
            href={
              tab.key === "all" ? "/portal/notifications" : "/portal/notifications?filter=unread"
            }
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
            <p className="text-sm font-medium">Nothing here yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Reminders for appointments and newly released results appear here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <NotificationList items={items} />
      )}
    </div>
  )
}

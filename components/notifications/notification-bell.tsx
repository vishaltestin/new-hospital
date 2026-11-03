"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Bell, CheckCheck, CircleAlert, ClipboardCheck, Info, Stamp } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/lib/actions/notifications"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"

export interface BellItem {
  id: string
  type: "INFO" | "TASK" | "ALERT" | "APPROVAL" | "SYSTEM"
  title: string
  link: string | null
  read: boolean
  createdAt: Date | string
}

const TYPE_ICON = {
  INFO: Info,
  TASK: ClipboardCheck,
  ALERT: CircleAlert,
  APPROVAL: Stamp,
  SYSTEM: Bell,
} as const

const TYPE_TONE = {
  INFO: "text-sky-600 dark:text-sky-400",
  TASK: "text-violet-600 dark:text-violet-400",
  ALERT: "text-rose-600 dark:text-rose-400",
  APPROVAL: "text-amber-600 dark:text-amber-400",
  SYSTEM: "text-muted-foreground",
} as const

export function NotificationBell({
  unread,
  items,
  allHref = "/notifications",
}: {
  unread: number
  items: BellItem[]
  allHref?: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  function open(item: BellItem) {
    startTransition(async () => {
      if (!item.read) {
        const result = await markNotificationReadAction({ id: item.id })
        if (!result.ok) toast.error(result.error)
      }
      if (item.link) router.push(item.link)
      else router.push(allHref)
      router.refresh()
    })
  }

  function markAll() {
    startTransition(async () => {
      const result = await markAllNotificationsReadAction({})
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.data.count === 0 ? "Nothing unread" : `${result.data.count} marked read`)
      router.refresh()
    })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="relative"
          aria-label={unread > 0 ? `Notifications — ${unread} unread` : "Notifications"}
        >
          <Bell />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center justify-between px-2 py-1.5">
          <DropdownMenuLabel className="p-0 text-sm">Notifications</DropdownMenuLabel>
          <Button
            variant="ghost"
            size="xs"
            disabled={isPending || unread === 0}
            onClick={markAll}
          >
            <CheckCheck /> Mark all
          </Button>
        </div>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            Nothing yet. Approvals, alerts and reminders land here.
          </p>
        ) : (
          items.map((item) => {
            const Icon = TYPE_ICON[item.type]
            return (
              <DropdownMenuItem
                key={item.id}
                onSelect={(event) => {
                  event.preventDefault()
                  open(item)
                }}
                className="flex items-start gap-2 py-2"
              >
                <Icon className={cn("mt-0.5 size-4 shrink-0", TYPE_TONE[item.type])} />
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block truncate text-sm",
                      item.read ? "text-muted-foreground" : "font-medium"
                    )}
                  >
                    {item.title}
                  </span>
                  <span className="block text-[11px] text-muted-foreground">
                    {formatRelative(item.createdAt)}
                  </span>
                </span>
                {!item.read && <span className="mt-1.5 size-2 rounded-full bg-primary" />}
              </DropdownMenuItem>
            )
          })
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="justify-center text-sm">
          <Link href={allHref}>See all notifications</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function UnreadBadge({ unread }: { unread: number }) {
  if (unread === 0) return null
  return (
    <Badge variant="destructive" className="ml-1 h-4 px-1 text-[10px]">
      {unread}
    </Badge>
  )
}

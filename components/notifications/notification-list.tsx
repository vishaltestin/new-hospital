"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  Bell,
  Check,
  CheckCheck,
  CircleAlert,
  ClipboardCheck,
  Info,
  Stamp,
  Undo2,
} from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  clearReadNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  markNotificationUnreadAction,
} from "@/lib/actions/notifications"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"

export interface NotificationRowItem {
  id: string
  type: "INFO" | "TASK" | "ALERT" | "APPROVAL" | "SYSTEM"
  title: string
  body: string
  link: string | null
  entity: string | null
  read: boolean
  createdAt: Date | string
  from: string | null
}

const TYPE_ICON = {
  INFO: Info,
  TASK: ClipboardCheck,
  ALERT: CircleAlert,
  APPROVAL: Stamp,
  SYSTEM: Bell,
} as const

const TYPE_TONE = {
  INFO: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  TASK: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  ALERT: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  APPROVAL: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  SYSTEM: "bg-muted text-muted-foreground",
} as const

export function NotificationToolbar({ unread, read }: { unread: number; read: number }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  function run(
    action: () => Promise<{ ok: boolean; error?: string }>,
    message: (count: number) => string
  ) {
    startTransition(async () => {
      const result = (await action()) as
        | { ok: true; data: { count: number } }
        | { ok: false; error: string }
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(message(result.data.count))
      router.refresh()
    })
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={isPending || unread === 0}
        onClick={() =>
          run(
            () => markAllNotificationsReadAction({}),
            (count) => (count === 0 ? "Nothing unread" : `${count} marked read`)
          )
        }
      >
        <CheckCheck /> Mark all read
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={isPending || read === 0}
        onClick={() =>
          run(
            () => clearReadNotificationsAction({}),
            (count) => `${count} cleared`
          )
        }
      >
        Clear read
      </Button>
    </div>
  )
}

export function NotificationList({ items }: { items: NotificationRowItem[] }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  function toggle(item: NotificationRowItem) {
    startTransition(async () => {
      const result = item.read
        ? await markNotificationUnreadAction({ id: item.id })
        : await markNotificationReadAction({ id: item.id })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      router.refresh()
    })
  }

  return (
    <Card>
      <CardContent className="divide-y p-0">
        {items.map((item) => {
          const Icon = TYPE_ICON[item.type]
          return (
            <div
              key={item.id}
              className={cn(
                "flex items-start gap-3 px-4 py-3",
                item.read ? "opacity-70" : "bg-primary/[0.03]"
              )}
            >
              <span className={cn("mt-0.5 rounded-md p-1.5", TYPE_TONE[item.type])}>
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={cn("text-sm", item.read ? "" : "font-medium")}>{item.title}</p>
                  <Badge variant="outline" className="h-4 px-1 text-[10px] uppercase">
                    {item.type}
                  </Badge>
                </div>
                <p className="mt-0.5 whitespace-pre-line text-xs text-muted-foreground">
                  {item.body}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {formatRelative(item.createdAt)}
                  {item.from ? ` · from ${item.from}` : ""}
                  {item.link ? (
                    <>
                      {" · "}
                      <Link href={item.link} className="underline underline-offset-2">
                        open
                      </Link>
                    </>
                  ) : null}
                </p>
              </div>
              <Button
                size="icon-xs"
                variant="ghost"
                disabled={isPending}
                aria-label={item.read ? "Mark unread" : "Mark read"}
                onClick={() => toggle(item)}
              >
                {item.read ? <Undo2 /> : <Check />}
              </Button>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

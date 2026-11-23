"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  ChevronDown,
  LogOut,
  Moon,
  Search,
  Settings,
  Sun,
  UserRound,
} from "lucide-react"
import { useTheme } from "next-themes"
import { toast } from "sonner"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { NotificationBell, type BellItem } from "@/components/notifications/notification-bell"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { logoutAction } from "@/lib/actions/auth"
import { broadcastSignOut } from "@/components/auth/idle-logout"
import { initials } from "@/lib/format"

export interface TopbarUser {
  name: string
  email: string
  designation: string | null
  employeeCode: string | null
  roles: { name: string; color: string }[]
  canManageSettings?: boolean
}

export interface TopbarNotifications {
  unread: number
  items: BellItem[]
}

export function Topbar({
  user,
  notifications,
}: {
  user: TopbarUser
  notifications?: TopbarNotifications
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const { resolvedTheme, setTheme } = useTheme()

  function handleSignOut() {
    startTransition(async () => {
      const result = await logoutAction()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      broadcastSignOut()
      toast.success("Signed out")
      router.replace("/login")
      router.refresh()
    })
  }

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-card px-3 lg:px-5">
      <SidebarTrigger className="text-muted-foreground" />
      <Separator orientation="vertical" className="mx-1 h-5" />

      <button
        type="button"
        onClick={() => window.dispatchEvent(new CustomEvent("df:open-command"))}
        className="group flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border bg-muted/60 px-3 text-left text-sm text-muted-foreground transition-colors hover:border-input hover:bg-card hover:text-foreground sm:max-w-sm"
        aria-label="Search patients and modules"
      >
        <Search className="size-4 shrink-0 opacity-70" />
        <span className="truncate">Search patients, UHID, modules…</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 font-mono text-[10px] text-muted-foreground sm:inline">
          ⌘K
        </kbd>
      </button>

      <div className="ml-auto flex items-center gap-1">
        {notifications ? (
          <NotificationBell unread={notifications.unread} items={notifications.items} />
        ) : null}

        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Toggle theme"
          className="text-muted-foreground"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        >
          {resolvedTheme === "dark" ? <Sun /> : <Moon />}
        </Button>

        <Separator orientation="vertical" className="mx-1 hidden h-6 sm:block" />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-10 gap-2.5 px-1.5 sm:pr-2.5">
              <Avatar className="size-8">
                <AvatarFallback className="bg-brand-soft text-[11px] font-semibold text-primary">
                  {initials(user.name)}
                </AvatarFallback>
              </Avatar>
              <span className="hidden min-w-0 flex-col items-start leading-tight md:flex">
                <span className="max-w-40 truncate text-[0.82rem] font-medium">
                  {user.name}
                </span>
                <span className="max-w-40 truncate text-[0.7rem] font-normal text-muted-foreground">
                  {user.roles[0]?.name ?? user.designation ?? "Team member"}
                </span>
              </span>
              <ChevronDown className="hidden size-3.5 opacity-50 md:block" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="space-y-1 py-2">
              <p className="text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs font-normal text-muted-foreground">
                {user.email}
              </p>
              {[user.designation, user.employeeCode].filter(Boolean).length > 0 ? (
                <p className="truncate text-xs font-normal text-muted-foreground">
                  {[user.designation, user.employeeCode].filter(Boolean).join(" · ")}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-1 pt-1">
                {user.roles.slice(0, 3).map((role) => (
                  <Badge key={role.name} variant="secondary" className="text-[10px] font-normal">
                    {role.name}
                  </Badge>
                ))}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem asChild>
                <Link href="/profile">
                  <UserRound /> My profile &amp; security
                </Link>
              </DropdownMenuItem>
              {user.canManageSettings ? (
                <DropdownMenuItem asChild>
                  <Link href="/admin/settings">
                    <Settings /> Hospital settings
                  </Link>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={isPending}
              onClick={handleSignOut}
            >
              <LogOut /> {isPending ? "Signing out…" : "Sign out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}

"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  ChevronDown,
  LogOut,
  Moon,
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
import { initials } from "@/lib/format"

export interface TopbarUser {
  name: string
  email: string
  designation: string | null
  employeeCode: string | null
  roles: { name: string; color: string }[]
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
      toast.success("Signed out")
      router.replace("/login")
      router.refresh()
    })
  }

  return (
    <header className="sticky top-0 z-20 flex h-13 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur">
      <SidebarTrigger />
      <Separator orientation="vertical" className="mx-1 h-5" />

      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-muted-foreground">
          {[user.designation, user.employeeCode].filter(Boolean).join(" · ") ||
            "Hospital team member"}
        </p>
      </div>

      <div className="hidden items-center gap-1 md:flex">
        {user.roles.slice(0, 2).map((role) => (
          <Badge
            key={role.name}
            variant="secondary"
            className="text-[11px] font-normal"
          >
            {role.name}
          </Badge>
        ))}
        {user.roles.length > 2 ? (
          <Badge variant="outline" className="text-[11px] font-normal">
            +{user.roles.length - 2}
          </Badge>
        ) : null}
      </div>

      {notifications ? (
        <NotificationBell unread={notifications.unread} items={notifications.items} />
      ) : null}

      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Toggle theme"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      >
        {resolvedTheme === "dark" ? <Sun /> : <Moon />}
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="gap-2 pl-1">
            <Avatar className="size-6">
              <AvatarFallback className="text-[10px]">
                {initials(user.name)}
              </AvatarFallback>
            </Avatar>
            <span className="hidden max-w-32 truncate text-sm sm:inline">
              {user.name}
            </span>
            <ChevronDown className="size-3.5 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="space-y-0.5">
            <p className="text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs font-normal text-muted-foreground">
              {user.email}
            </p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem asChild>
              <Link href="/profile">
                <UserRound /> My profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/admin/settings">
                <Settings /> Settings
              </Link>
            </DropdownMenuItem>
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
    </header>
  )
}

"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Cross, Lock } from "lucide-react"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar"
import { Badge } from "@/components/ui/badge"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { visibleSections } from "@/lib/navigation"

export function AppSidebar({
  permissions,
  organizationName,
  facilityName,
}: {
  permissions: string[]
  organizationName: string
  facilityName: string | null
}) {
  const pathname = usePathname()
  const { state } = useSidebar()
  const collapsed = state === "collapsed"

  const canAccess = (permission?: string) =>
    !permission || permissions.includes(permission)

  const sections = visibleSections(canAccess)

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/dashboard">
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
                  <Cross className="size-4" strokeWidth={2.5} />
                </span>
                {!collapsed && (
                  <span className="flex min-w-0 flex-col leading-tight">
                    <span className="truncate text-sm font-semibold">
                      {organizationName}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {facilityName ?? "Hospital Management"}
                    </span>
                  </span>
                )}
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="scrollbar-thin">
        {sections.map((section) => (
          <SidebarGroup key={section.label}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map((item) => {
                  const isActive =
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`)
                  const locked = item.status === "soon"

                  const button = (
                    <SidebarMenuButton
                      asChild={!locked}
                      isActive={isActive}
                      disabled={locked}
                      className="justify-between"
                    >
                      {locked ? (
                        <span className="flex w-full items-center gap-2 opacity-60">
                          <item.icon className="size-4" />
                          {!collapsed && (
                            <span className="truncate">{item.title}</span>
                          )}
                          {!collapsed && (
                            <Badge
                              variant="outline"
                              className="ml-auto px-1 py-0 text-[10px] font-normal"
                            >
                              P{item.phase}
                            </Badge>
                          )}
                        </span>
                      ) : (
                        <Link href={item.href}>
                          <item.icon className="size-4" />
                          <span>{item.title}</span>
                        </Link>
                      )}
                    </SidebarMenuButton>
                  )

                  return (
                    <SidebarMenuItem key={item.href}>
                      {collapsed ? (
                        <Tooltip>
                          <TooltipTrigger asChild>{button}</TooltipTrigger>
                          <TooltipContent side="right">
                            {item.title}
                            {locked ? ` · Phase ${item.phase}` : ""}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        button
                      )}
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarSeparator />
      <SidebarFooter>
        {!collapsed ? (
          <p className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-muted-foreground">
            <Lock className="size-3" />
            Role-based access · audited
          </p>
        ) : null}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

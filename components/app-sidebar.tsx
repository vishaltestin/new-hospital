"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { LogoMark } from "@/components/brand/logo"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { visibleSections } from "@/lib/navigation"
import { cn } from "@/lib/utils"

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
  const { state, isMobile, setOpenMobile } = useSidebar()
  const collapsed = state === "collapsed" && !isMobile

  const canAccess = (permission?: string) =>
    !permission || permissions.includes(permission)

  const sections = visibleSections(canAccess)

  // The most specific matching entry wins, so /billing/charges does not also
  // light up /billing when both are registered.
  const allHrefs = sections.flatMap((section) =>
    section.items.map((item) => item.href)
  )
  const activeHref = allHrefs
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0]

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-3 py-0">
        <Link
          href="/dashboard"
          className="flex items-center gap-2.5 rounded-md px-1 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          onClick={() => isMobile && setOpenMobile(false)}
        >
          <LogoMark className="size-7" />
          {!collapsed && (
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-[0.9rem] font-semibold tracking-[-0.01em] text-foreground">
                {organizationName}
              </span>
              <span className="truncate text-[0.7rem] text-muted-foreground">
                {facilityName?.startsWith(organizationName)
                  ? facilityName.slice(organizationName.length).trim()
                  : (facilityName ?? "Hospital Management")}
              </span>
            </span>
          )}
        </Link>
      </SidebarHeader>

      <SidebarContent className="scrollbar-thin gap-0 px-1.5 py-2">
        {sections.map((section) => (
          <SidebarGroup key={section.label} className="py-1">
            <SidebarGroupLabel className="h-7 px-2.5 text-[0.7rem] font-medium text-muted-foreground/80">
              {section.label.charAt(0) + section.label.slice(1).toLowerCase()}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-px">
                {section.items.map((item) => {
                  const isActive = item.href === activeHref
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        isActive={isActive}
                        tooltip={item.title}
                        className={cn(
                          "h-8 gap-2.5 rounded-md px-2.5 text-[0.84rem] text-sidebar-foreground hover:bg-muted hover:text-foreground",
                          "data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground"
                        )}
                      >
                        <Link
                          href={item.href}
                          onClick={() => isMobile && setOpenMobile(false)}
                        >
                          <item.icon
                            className={cn(
                              "size-4 shrink-0",
                              isActive ? "text-sidebar-primary" : "text-muted-foreground"
                            )}
                            strokeWidth={1.8}
                          />
                          <span className="truncate">{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}

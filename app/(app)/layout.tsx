import { AppSidebar } from "@/components/app-sidebar"
import { CommandPalette } from "@/components/command-palette"
import { IdleLogout } from "@/components/auth/idle-logout"
import { Topbar } from "@/components/topbar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { requireSession } from "@/lib/rbac/guard"
import { getNotificationSummary } from "@/lib/queries/notifications"

/**
 * Authenticated shell. This is the authoritative session gate for every page in
 * the group: the proxy only checks for a cookie, here the account status, token
 * version, roles and permissions are actually loaded from the database.
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const context = await requireSession()
  const notifications = await getNotificationSummary(context)

  return (
    <SidebarProvider>
      <AppSidebar
        permissions={context.permissions}
        organizationName={context.organizationName ?? "DigitalFueled"}
        facilityName={context.facilityName}
      />
      <SidebarInset>
        <Topbar
          user={{
            name: context.name,
            email: context.email,
            designation: context.designation,
            employeeCode: context.employeeCode,
            roles: context.roles.map((role) => ({
              name: role.name,
              color: role.color,
            })),
            canManageSettings: context.can("setting:read"),
          }}
          notifications={notifications}
        />
        <div
          id="content"
          className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7"
        >
          {children}
        </div>
        <CommandPalette permissions={context.permissions} />
        <IdleLogout />
      </SidebarInset>
    </SidebarProvider>
  )
}

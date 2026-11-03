import { AppSidebar } from "@/components/app-sidebar"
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
        organizationName={context.organizationName ?? "Meridian"}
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
          }}
          notifications={notifications}
        />
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}

import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { ShieldCheck, Users } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { DeleteRoleButton } from "@/components/admin/delete-role-button"
import { PermissionMatrix } from "@/components/admin/permission-matrix"
import { requirePermission } from "@/lib/rbac/guard"
import { getRoleWithPermissions } from "@/lib/queries/admin"
import { formatDate, initials } from "@/lib/format"

export const metadata: Metadata = { title: "Role permissions" }
export const dynamic = "force-dynamic"

export default async function RoleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const context = await requirePermission("role:read", {
    nextPath: `/admin/roles/${id}`,
  })

  const role = await getRoleWithPermissions(id)
  if (!role) notFound()

  return (
    <div className="space-y-4">
      <PageHeader
        title={role.name}
        description={
          role.description ?? "No description provided for this role."
        }
        icon={ShieldCheck}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Roles", href: "/admin/roles" },
          { label: role.name },
        ]}
        actions={
          <>
            <Badge
              variant="secondary"
              className="h-8 px-2.5 font-mono text-xs font-normal"
            >
              {role.slug}
            </Badge>
            <Badge variant="outline" className="h-8 gap-1 px-2.5 font-normal">
              <Users className="size-3.5" /> {role._count.users} assigned
            </Badge>
            {!role.isSystem && context.can("role:delete") ? (
              <DeleteRoleButton
                roleId={role.id}
                roleName={role.name}
                assignedUsers={role._count.users}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-4">
        <Card className="xl:col-span-3">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">
              Permission matrix
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Grant exactly what this role needs. Sensitive permissions are
              flagged and always audited.
            </p>
          </CardHeader>
          <CardContent>
            <PermissionMatrix
              roleId={role.id}
              initialPermissions={role.permissions.map(
                (entry) => entry.permission.key
              )}
              canEdit={context.can("role:update")}
              isSystemRole={role.isSystem}
            />
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Role details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Type</span>
                <span>{role.isSystem ? "System" : "Custom"}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Priority</span>
                <span className="tabular-nums">{role.priority}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Colour</span>
                <span className="capitalize">{role.color}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Created</span>
                <span>{formatDate(role.createdAt)}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Permissions</span>
                <span className="tabular-nums">{role._count.permissions}</span>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Recent holders
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {role.users.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No users hold this role yet.
                </p>
              ) : (
                role.users.map((assignment) => (
                  <div
                    key={assignment.userId}
                    className="flex items-center gap-2"
                  >
                    <Avatar className="size-7">
                      <AvatarFallback className="text-[10px]">
                        {initials(assignment.user.name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs">{assignment.user.name}</p>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {assignment.user.email}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[9px] font-normal">
                      {assignment.scope}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

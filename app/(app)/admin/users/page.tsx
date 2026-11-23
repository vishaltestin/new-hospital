import type { Metadata } from "next"
import { Users } from "lucide-react"

import { TableFilter } from "@/components/data-table"
import { UsersTable } from "@/components/admin/users-table"
import { PageHeader } from "@/components/page-header"
import { InviteUserDialog } from "@/components/admin/invite-user-dialog"
import type { UserRow } from "@/components/admin/user-columns"
import { requirePermission } from "@/lib/rbac/guard"
import { listDepartments, listRoles, listUsers } from "@/lib/queries/admin"

export const metadata: Metadata = { title: "Users" }
export const dynamic = "force-dynamic"

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const context = await requirePermission("user:read", {
    nextPath: "/admin/users",
  })
  const raw = await searchParams

  const page = Math.max(1, Number(raw.page) || 1)
  const statusParam = typeof raw.status === "string" ? raw.status : undefined
  const roleId = typeof raw.roleId === "string" ? raw.roleId : undefined

  const [result, roles, departments] = await Promise.all([
    listUsers(context, {
      q: typeof raw.q === "string" ? raw.q : undefined,
      status: statusParam as UserRow["status"] | undefined,
      roleId,
      page,
      pageSize: 10,
    }),
    listRoles(),
    listDepartments(context),
  ])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Users"
        description="Staff accounts, role assignments and sign-in activity. Deactivating a user revokes their sessions immediately."
        icon={Users}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Administration" },
          { label: "Users" },
        ]}
        actions={
          context.can("user:create") ? (
            <InviteUserDialog
              roles={roles.map((role) => ({
                id: role.id,
                name: role.name,
                description: role.description,
              }))}
              departments={departments.map((department) => ({
                id: department.id,
                name: department.name,
              }))}
            />
          ) : null
        }
      />

      <UsersTable
        rows={result.rows as UserRow[]}
        total={result.total}
        page={result.page}
        pageSize={result.pageSize}
        pageCount={result.pageCount}
        options={{
          roles: roles.map((role) => ({
            id: role.id,
            name: role.name,
            description: role.description,
          })),
          departments: departments.map((department) => ({
            id: department.id,
            name: department.name,
          })),
          currentUserId: context.userId,
          canUpdate: context.can("user:update"),
          canAssign: context.can("role:assign"),
          canReset: context.can("user:reset"),
        }}
        filterSlot={
          <>
            <TableFilter
              param="status"
              label="Status"
              value={statusParam ?? ""}
              options={[
                { value: "ACTIVE", label: "Active" },
                { value: "INVITED", label: "Invited" },
                { value: "SUSPENDED", label: "Suspended" },
                { value: "INACTIVE", label: "Inactive" },
              ]}
            />
            <TableFilter
              param="roleId"
              label="Role"
              value={roleId ?? ""}
              options={roles.map((role) => ({
                value: role.id,
                label: role.name,
              }))}
            />
          </>
        }
      />
    </div>
  )
}

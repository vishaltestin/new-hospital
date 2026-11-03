import type { Metadata } from "next"
import Link from "next/link"
import { ArrowUpRight, ShieldCheck, Users } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { CreateRoleDialog } from "@/components/admin/create-role-dialog"
import { requirePermission } from "@/lib/rbac/guard"
import { listRoles } from "@/lib/queries/admin"
import { PERMISSION_KEYS } from "@/lib/rbac/permissions"

export const metadata: Metadata = { title: "Roles & permissions" }
export const dynamic = "force-dynamic"

export default async function RolesPage() {
  const context = await requirePermission("role:read", {
    nextPath: "/admin/roles",
  })
  const roles = await listRoles()

  const systemRoles = roles.filter((role) => role.isSystem)
  const customRoles = roles.filter((role) => !role.isSystem)

  return (
    <div className="space-y-4">
      <PageHeader
        title="Roles & permissions"
        description={`${roles.length} roles composed from ${PERMISSION_KEYS.length} granular permissions. Edits take effect immediately and are audited.`}
        icon={ShieldCheck}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Administration" },
          { label: "Roles" },
        ]}
        actions={context.can("role:create") ? <CreateRoleDialog /> : null}
      />

      {[
        {
          title: "System roles",
          roles: systemRoles,
          hint: "Seeded defaults — editable but not deletable.",
        },
        {
          title: "Custom roles",
          roles: customRoles,
          hint: "Created by your team.",
        },
      ].map((section) =>
        section.roles.length === 0 ? null : (
          <section key={section.title} className="space-y-2">
            <div className="flex items-baseline gap-2">
              <h2 className="text-sm font-medium">{section.title}</h2>
              <span className="text-xs text-muted-foreground">
                {section.hint}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {section.roles.map((role) => (
                <Card
                  key={role.id}
                  className="group transition-colors hover:border-foreground/20"
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-sm font-medium">
                        {role.name}
                      </CardTitle>
                      <div className="flex items-center gap-1">
                        {role.isSystem ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] font-normal"
                          >
                            system
                          </Badge>
                        ) : null}
                        <Badge
                          variant="secondary"
                          className="font-mono text-[10px] font-normal"
                        >
                          {role.slug}
                        </Badge>
                      </div>
                    </div>
                    <p className="line-clamp-2 min-h-8 text-xs text-muted-foreground">
                      {role.description ?? "No description."}
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1 tabular-nums">
                        <ShieldCheck className="size-3" />
                        {role._count.permissions} perms
                      </span>
                      <span className="flex items-center gap-1 tabular-nums">
                        <Users className="size-3" />
                        {role._count.users} users
                      </span>
                      <span className="tabular-nums">P{role.priority}</span>
                    </div>
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="w-full justify-between"
                    >
                      <Link href={`/admin/roles/${role.id}`}>
                        Manage permissions <ArrowUpRight />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )
      )}
    </div>
  )
}

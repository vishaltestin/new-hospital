import type { Metadata } from "next"
import { KeyRound, ShieldCheck, UserRound } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { PageHeader } from "@/components/page-header"
import { ChangePasswordForm } from "@/components/auth/change-password-form"
import { requireSession } from "@/lib/rbac/guard"
import { PERMISSION_CATALOGUE } from "@/lib/rbac/permissions"
import { formatDateTime, initials } from "@/lib/format"

export const metadata: Metadata = { title: "My profile" }
export const dynamic = "force-dynamic"

export default async function ProfilePage() {
  const context = await requireSession("/profile")

  const granted = PERMISSION_CATALOGUE.filter((permission) =>
    context.permissions.includes(permission.key)
  )

  const byGroup = granted.reduce<Record<string, typeof granted>>(
    (groups, permission) => {
      groups[permission.group] = groups[permission.group]
        ? [...groups[permission.group], permission]
        : [permission]
      return groups
    },
    {}
  )

  return (
    <div className="space-y-4">
      <PageHeader
        title="My profile"
        description="Your account, effective permissions and security settings."
        icon={UserRound}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Profile" },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardContent className="space-y-4 pt-5">
            <div className="flex items-center gap-3">
              <Avatar className="size-12">
                <AvatarFallback>{initials(context.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate font-medium">{context.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {context.email}
                </p>
              </div>
            </div>
            <Separator />
            <div className="space-y-2 text-xs">
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Designation</span>
                <span>{context.designation ?? "—"}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Employee code</span>
                <span className="font-mono">{context.employeeCode ?? "—"}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Department</span>
                <span>{context.departmentName ?? "—"}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Facility</span>
                <span>{context.facilityName ?? "—"}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Organisation</span>
                <span>{context.organizationName ?? "—"}</span>
              </p>
            </div>
            <Separator />
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">Roles</p>
              <div className="flex flex-wrap gap-1">
                {context.roles.map((role) => (
                  <Badge
                    key={role.id}
                    variant="secondary"
                    className="font-normal"
                  >
                    {role.name}
                    <span className="ml-1 text-[10px] text-muted-foreground">
                      {role.scope}
                    </span>
                  </Badge>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Loaded at {formatDateTime(new Date())} ·{" "}
              {context.permissions.length} effective permissions
            </p>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
              <ShieldCheck className="size-3.5" /> Effective permissions
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              The union of every permission granted by your roles. This is
              exactly what the server enforces.
            </p>
          </CardHeader>
          <CardContent className="max-h-[420px] space-y-3 overflow-y-auto">
            {Object.entries(byGroup).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No permissions granted.
              </p>
            ) : (
              Object.entries(byGroup).map(([group, permissions]) => (
                <div key={group} className="space-y-1.5">
                  <p className="text-[11px] font-medium tracking-wide uppercase">
                    {group}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {permissions.map((permission) => (
                      <Badge
                        key={permission.key}
                        variant="outline"
                        className="font-mono text-[10px] font-normal"
                      >
                        {permission.key}
                      </Badge>
                    ))}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="max-w-xl">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
            <KeyRound className="size-3.5" /> Change password
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Changing your password signs out every other device.
          </p>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>
    </div>
  )
}

import type { Metadata } from "next"
import { Building2 } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { CreateDepartmentDialog } from "@/components/admin/create-department-dialog"
import { DepartmentActions } from "@/components/admin/department-actions"
import { requirePermission } from "@/lib/rbac/guard"
import { listDepartments } from "@/lib/queries/admin"

export const metadata: Metadata = { title: "Departments" }
export const dynamic = "force-dynamic"

const TYPE_BADGE: Record<string, string> = {
  CLINICAL: "Clinical",
  DIAGNOSTIC: "Diagnostic",
  SUPPORT: "Support",
  ADMINISTRATIVE: "Administrative",
}

export default async function DepartmentsPage() {
  const context = await requirePermission("department:read", {
    nextPath: "/admin/departments",
  })
  const departments = await listDepartments(context)
  const canManage = context.can("department:manage")

  const grouped = Object.entries(
    departments.reduce<Record<string, typeof departments>>(
      (groups, department) => {
        const key = department.type
        groups[key] = groups[key] ? [...groups[key], department] : [department]
        return groups
      },
      {}
    )
  )

  return (
    <div className="space-y-4">
      <PageHeader
        title="Departments"
        description="Clinical, diagnostic, support and administrative units. Department membership drives data scoping and reporting."
        icon={Building2}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Administration" },
          { label: "Departments" },
        ]}
        actions={
          context.can("department:manage") && context.facilityId ? (
            <CreateDepartmentDialog facilityId={context.facilityId} />
          ) : null
        }
      />

      {grouped.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No departments configured yet.
          </CardContent>
        </Card>
      ) : (
        grouped.map(([type, items]) => (
          <section key={type} className="space-y-2">
            <h2 className="text-sm font-medium">{TYPE_BADGE[type] ?? type}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((department) => (
                <Card key={department.id} className={department.isActive ? undefined : "opacity-60"}>
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-sm font-medium">
                        {department.name}
                      </CardTitle>
                      <div className="flex items-center gap-1">
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px] font-normal"
                        >
                          {department.code}
                        </Badge>
                        {canManage && context.facilityId ? (
                          <DepartmentActions
                            facilityId={context.facilityId}
                            isActive={department.isActive}
                            department={{
                              id: department.id,
                              name: department.name,
                              code: department.code,
                              type: department.type,
                              description: department.description,
                              location: department.location,
                              phone: department.phone,
                              costCenter: department.costCenter,
                            }}
                          />
                        ) : null}
                      </div>
                    </div>
                    <p className="line-clamp-2 min-h-8 text-xs text-muted-foreground">
                      {department.description ?? "No description."}
                    </p>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>{department._count.users} staff</span>
                    <span>{department.location ?? "—"}</span>
                    <Badge
                      variant={department.isActive ? "secondary" : "outline"}
                      className="text-[10px] font-normal"
                    >
                      {department.isActive ? "active" : "inactive"}
                    </Badge>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  )
}

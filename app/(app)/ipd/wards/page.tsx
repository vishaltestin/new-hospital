import type { Metadata } from "next"
import { Building2 } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { WardManager } from "@/components/ipd/ward-manager"
import { requirePermission } from "@/lib/rbac/guard"
import { getBedBoard } from "@/lib/queries/ipd"
import { listDepartments } from "@/lib/queries/admin"

export const metadata: Metadata = { title: "Wards & beds" }
export const dynamic = "force-dynamic"

export default async function WardsPage() {
  const context = await requirePermission("ward:read", {
    nextPath: "/ipd/wards",
  })

  const [board, departments] = await Promise.all([
    getBedBoard(context),
    listDepartments(context),
  ])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Wards & beds"
        description="Ward master data: create units, add beds with their nightly tariff, and close wards for renovation."
        icon={Building2}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "IPD", href: "/ipd" },
          { label: "Wards" },
        ]}
      />

      {context.can("ward:manage") ? (
        <WardManager
          wards={board.wards.map((ward) => ({
            id: ward.id,
            name: ward.name,
            code: ward.code,
            type: ward.type,
            floor: ward.floor,
            isActive: true,
            occupancy: {
              total: ward.summary.total,
              occupied: ward.summary.occupied,
              available: ward.summary.available,
            },
            beds: ward.beds.map((bed) => ({
              id: bed.id,
              code: bed.code,
              status: bed.status,
              dailyRate: bed.dailyRate,
            })),
          }))}
          departments={departments.map((department) => ({
            id: department.id,
            name: department.name,
          }))}
          currency={context.organization?.currency ?? "INR"}
          locale={context.organization?.locale ?? "en-IN"}
        />
      ) : (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          You can view wards but not change them. Ask an administrator for{" "}
          <code>ward:manage</code>.
        </p>
      )}
    </div>
  )
}

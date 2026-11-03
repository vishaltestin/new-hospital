import type { Metadata } from "next"
import { Eye, ScrollText } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { DataTable, TableFilter } from "@/components/data-table"
import { PageHeader } from "@/components/page-header"
import { auditColumns, type AuditRow } from "@/components/admin/audit-columns"
import { requirePermission } from "@/lib/rbac/guard"
import { getAuditFacets, listAuditEntries } from "@/lib/queries/admin"

export const metadata: Metadata = { title: "Audit trail" }
export const dynamic = "force-dynamic"

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const context = await requirePermission("audit:read", {
    nextPath: "/admin/audit",
  })
  const raw = await searchParams

  const page = Math.max(1, Number(raw.page) || 1)
  const action = typeof raw.action === "string" ? raw.action : undefined
  const entity = typeof raw.entity === "string" ? raw.entity : undefined
  const phiOnly = raw.phi === "true"

  const [result, facets] = await Promise.all([
    listAuditEntries(context, {
      q: typeof raw.q === "string" ? raw.q : undefined,
      action,
      entity,
      phiOnly,
      page,
      pageSize: 20,
    }),
    getAuditFacets(context),
  ])

  const phiCount =
    facets.byAction.find((entry) => entry.action === "READ")?.count ?? 0

  return (
    <div className="space-y-4">
      <PageHeader
        title="Audit trail"
        description="Append-only record of every mutation, sign-in, permission denial and protected-record access. Snapshots are redacted before storage."
        icon={ScrollText}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Administration" },
          { label: "Audit" },
        ]}
        actions={
          <Badge variant="outline" className="h-8 gap-1.5 px-2.5 font-normal">
            <Eye className="size-3.5" /> {phiCount} record reads
          </Badge>
        }
      />

      <DataTable<AuditRow>
        columns={auditColumns}
        data={result.rows as AuditRow[]}
        total={result.total}
        page={result.page}
        pageSize={result.pageSize}
        pageCount={result.pageCount}
        searchPlaceholder="Search summaries, actors or record IDs…"
        filterSlot={
          <>
            <TableFilter
              param="action"
              label="Action"
              value={action ?? ""}
              options={facets.byAction.map((entry) => ({
                value: entry.action,
                label: entry.action.replace(/_/g, " ").toLowerCase(),
              }))}
            />
            <TableFilter
              param="entity"
              label="Entity"
              value={entity ?? ""}
              options={facets.entities.map((name) => ({
                value: name,
                label: name,
              }))}
            />
            <TableFilter
              param="phi"
              label="PHI"
              value={phiOnly ? "true" : ""}
              options={[{ value: "true", label: "Patient access only" }]}
            />
          </>
        }
      />
    </div>
  )
}

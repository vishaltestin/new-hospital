import type { Metadata } from "next"
import Link from "next/link"
import { UserPlus, Users } from "lucide-react"

import { Button } from "@/components/ui/button"
import { DataTable, TableFilter } from "@/components/data-table"
import { PageHeader } from "@/components/page-header"
import { patientColumns, type PatientRow } from "@/components/patients/columns"
import { requirePermission } from "@/lib/rbac/guard"
import { listPatients } from "@/lib/queries/patients"
import { patientListQuerySchema, GENDER_LABELS } from "@/lib/validation/patient"

export const metadata: Metadata = { title: "Patients" }
export const dynamic = "force-dynamic"

export default async function PatientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const context = await requirePermission("patient:read", {
    nextPath: "/patients",
  })

  const raw = await searchParams
  const parsed = patientListQuerySchema.safeParse({
    q: typeof raw.q === "string" ? raw.q : undefined,
    status: typeof raw.status === "string" ? raw.status : undefined,
    gender: typeof raw.gender === "string" ? raw.gender : undefined,
    page: raw.page,
    pageSize: raw.pageSize,
    sort: raw.sort,
    dir: raw.dir,
  })

  const query = parsed.success
    ? parsed.data
    : { page: 1, pageSize: 10, sort: "registeredAt", dir: "desc" as const }

  const result = await listPatients(context, query)

  return (
    <div className="space-y-4">
      <PageHeader
        title="Patients"
        description={`Patient master index for ${context.organizationName ?? "this hospital"}. Every record carries a hospital-wide unique ID.`}
        icon={Users}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Patients" },
        ]}
        actions={
          context.can("patient:create") ? (
            <Button asChild size="sm">
              <Link href="/patients/new">
                <UserPlus /> Register patient
              </Link>
            </Button>
          ) : null
        }
      />

      <DataTable<PatientRow>
        columns={patientColumns}
        data={result.rows as PatientRow[]}
        total={result.total}
        page={result.page}
        pageSize={result.pageSize}
        pageCount={result.pageCount}
        searchPlaceholder="Search by name, UHID, phone or email…"
        filterSlot={
          <>
            <TableFilter
              param="status"
              label="Status"
              value={query.status ?? ""}
              options={[
                { value: "ACTIVE", label: "Active" },
                { value: "INACTIVE", label: "Inactive" },
                { value: "DECEASED", label: "Deceased" },
              ]}
            />
            <TableFilter
              param="gender"
              label="Gender"
              value={query.gender ?? ""}
              options={Object.entries(GENDER_LABELS).map(([value, label]) => ({
                value,
                label,
              }))}
            />
          </>
        }
        emptyState={
          <>
            <p>No patients match this view.</p>
            {context.can("patient:create") ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/patients/new">
                  <UserPlus /> Register the first patient
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
    </div>
  )
}

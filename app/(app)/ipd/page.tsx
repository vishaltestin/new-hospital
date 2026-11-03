import type { Metadata } from "next"
import Link from "next/link"
import { BedDouble, Building2, LogIn, LogOut, Users } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { BedBoard } from "@/components/ipd/bed-board"
import { requirePermission } from "@/lib/rbac/guard"
import { getBedBoard, getIpdStats, listAdmissions } from "@/lib/queries/ipd"
import { formatDateTime, formatRelative } from "@/lib/format"

export const metadata: Metadata = { title: "IPD & beds" }
export const dynamic = "force-dynamic"

export default async function IpdPage({
  searchParams,
}: {
  searchParams: Promise<{ ward?: string }>
}) {
  const context = await requirePermission("ipd:read", { nextPath: "/ipd" })
  const { ward } = await searchParams

  const [board, stats, admissions] = await Promise.all([
    getBedBoard(context, { wardId: ward }),
    getIpdStats(context),
    listAdmissions(context, { status: "ADMITTED" }),
  ])

  const recent = admissions.rows.slice(0, 8)

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inpatients & beds"
        description="Live census: who is in which bed, ward occupancy and today's admissions and discharges."
        icon={BedDouble}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "IPD" },
        ]}
        actions={
          <>
            {context.can("ward:manage") ? (
              <Button asChild size="sm" variant="outline">
                <Link href="/ipd/wards">
                  <Building2 /> Manage wards
                </Link>
              </Button>
            ) : null}
            {context.can("ipd:admit") ? (
              <Button asChild size="sm">
                <Link href="/ipd/new">
                  <LogIn /> Admit patient
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Inpatients"
          value={stats.currentInpatients}
          hint={`${stats.occupied} beds occupied`}
          icon={Users}
        />
        <StatCard
          label="Occupancy"
          value={`${stats.occupancyRate}%`}
          hint={`${stats.available} of ${stats.usable} beds free`}
          icon={BedDouble}
        />
        <StatCard
          label="Admitted today"
          value={stats.admittedToday}
          icon={LogIn}
        />
        <StatCard
          label="Discharged today"
          value={stats.dischargedToday}
          hint={`${stats.cleaning} beds cleaning`}
          icon={LogOut}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-muted-foreground">Ward</span>
        <Button asChild size="xs" variant={!ward ? "default" : "outline"}>
          <Link href="/ipd">All wards</Link>
        </Button>
        {board.wards.map((entry) => (
          <Button
            key={entry.id}
            asChild
            size="xs"
            variant={ward === entry.id ? "default" : "outline"}
          >
            <Link href={`/ipd?ward=${entry.id}`}>
              {entry.name}
              <Badge
                variant="secondary"
                className="ml-1 px-1 py-0 text-[9px] tabular-nums"
              >
                {entry.summary.available}
              </Badge>
            </Link>
          </Button>
        ))}
      </div>

      {board.wards.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No wards configured yet.{" "}
            {context.can("ward:manage") ? (
              <Link href="/ipd/wards" className="underline">
                Create the first ward
              </Link>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <BedBoard
          wards={board.wards}
          canManageBeds={
            context.can("bed:release") || context.can("ward:manage")
          }
        />
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">
            Current inpatients
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              The house is empty right now.
            </p>
          ) : (
            recent.map((admission) => (
              <div
                key={admission.id}
                className="flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs"
              >
                <Link
                  href={`/ipd/${admission.id}`}
                  className="font-mono hover:underline"
                >
                  {admission.admissionNo}
                </Link>
                <Link
                  href={`/patients/${admission.patient.id}`}
                  className="font-medium hover:underline"
                >
                  {admission.patient.firstName} {admission.patient.lastName}
                </Link>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {admission.patient.mrn}
                </span>
                <span className="truncate text-muted-foreground">
                  {admission.reason ?? "—"}
                </span>
                <span className="ml-auto flex items-center gap-2 text-muted-foreground">
                  <span className="truncate">
                    {admission.ward?.name ?? "—"}
                    {admission.bed ? ` · ${admission.bed.code}` : ""}
                  </span>
                  <Separator orientation="vertical" className="h-3" />
                  <span
                    className="tabular-nums"
                    title={formatDateTime(admission.admittedAt)}
                  >
                    {formatRelative(admission.admittedAt)}
                  </span>
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  )
}

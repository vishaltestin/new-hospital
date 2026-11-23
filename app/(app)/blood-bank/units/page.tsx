import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, TestTube, Users } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import {
  BloodGroupTag,
  BloodUnitStatusBadge,
  ExpiryBadge,
} from "@/components/pharmacy/status-badges"
import {
  CollectUnitDialog,
  DiscardUnitButton,
  DonorDialog,
  ScreenUnitDialog,
} from "@/components/bloodbank/bloodbank-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { daysUntil } from "@/lib/pharmacy/stock"
import { listBloodUnits, listDonors } from "@/lib/queries/bloodbank"
import { formatRelative } from "@/lib/format"
import { BLOOD_COMPONENT_LABELS } from "@/lib/validation/pharmacy"
import { cn } from "@/lib/utils"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Blood units & donors" }
export const dynamic = "force-dynamic"

const FILTERS = [
  { key: "available", label: "Available" },
  { key: "reserved", label: "Reserved / issued" },
  { key: "discarded", label: "Discarded" },
  { key: "all", label: "All units" },
] as const

export default async function BloodUnitsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>
}) {
  const context = await requirePermission("bloodbank:read", {
    nextPath: "/blood-bank/units",
  })
  const params = await searchParams
  const filter = (FILTERS.find((item) => item.key === params.filter)?.key ??
    "available") as "available" | "reserved" | "discarded" | "all"

  const [units, donors] = await Promise.all([
    listBloodUnits(context, { status: filter }),
    listDonors(context),
  ])

  const now = new Date()
  const canDonor = context.can("bloodbank:donor")
  const canUnit = context.can("bloodbank:unit")

  return (
    <div className="space-y-4">
      <PageHeader
        title="Blood units & donors"
        description="Collection, serology and the disposition of every bag in the fridge."
        icon={TestTube}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Blood bank", href: "/blood-bank" },
          { label: "Units" },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/blood-bank">
                <ArrowLeft /> Requests
              </Link>
            </Button>
            {canDonor ? <DonorDialog /> : null}
            {canUnit ? (
              <CollectUnitDialog
                donors={donors.map((donor) => ({
                  id: donor.id,
                  donorNo: donor.donorNo,
                  name: donor.name,
                  bloodGroup: donor.bloodGroup,
                }))}
              />
            ) : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map((item) => (
          <Button
            key={item.key}
            asChild
            size="xs"
            variant={item.key === filter ? "default" : "outline"}
          >
            <Link href={`/blood-bank/units?filter=${item.key}`}>
              {item.label}
            </Link>
          </Button>
        ))}
      </div>

      <DataGrid
        columns={[
          { id: "unit", header: "Unit" },
          { id: "group", header: "Group" },
          { id: "component", header: "Component" },
          { id: "serology", header: "Serology" },
          { id: "expiry", header: "Expiry" },
          { id: "donor", header: "Donor" },
          { id: "status", header: "Status" },
          { id: "actions", header: "Actions", align: "right" },
        ]}
        rows={units.map((unit) => {
          const reactive = unit.reactive
          const allNegative = unit.screened && !unit.reactive
          return {
            id: String(unit.id),
            className: "hover:bg-muted/40",
            cells: {
              unit: (
                <>
                  <span className="font-mono text-[11px]">{unit.unitNo}</span>
                  <p className="text-[10px] text-muted-foreground">
                    {unit.volumeMl} ml · {unit.storageLocation ?? "—"}
                  </p>
                </>
              ),
              group: (
                <>
                  <BloodGroupTag group={unit.bloodGroup} />
                </>
              ),
              component: (
                <>
                  {BLOOD_COMPONENT_LABELS[
                    unit.component as keyof typeof BLOOD_COMPONENT_LABELS
                  ] ?? unit.component}
                </>
              ),
              serology: (
                <>
                  {reactive ? (
                    <Badge variant="destructive" className="text-[10px]">
                      reactive
                    </Badge>
                  ) : allNegative ? (
                    <Badge variant="secondary" className="text-[10px]">
                      negative
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px]">
                      pending
                    </Badge>
                  )}
                </>
              ),
              expiry: (
                <>
                  <span className="flex items-center gap-1.5">
                    {unit.expiresAt.toISOString().slice(0, 10)}
                    <ExpiryBadge
                      bucket={unit.bucket}
                      days={daysUntil(unit.expiresAt, now)}
                    />
                  </span>
                </>
              ),
              donor: (
                <>
                  {unit.donor ? (
                    <span>
                      {unit.donor.name}
                      <span className="block font-mono text-[10px] text-muted-foreground">
                        {unit.donor.donorNo}
                      </span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">walk-in</span>
                  )}
                </>
              ),
              status: (
                <>
                  <BloodUnitStatusBadge status={unit.status} />
                </>
              ),
              actions: (
                <>
                  <div
                    className={cn(
                      "flex justify-end gap-1",
                      !canUnit && "pointer-events-none opacity-50"
                    )}
                  >
                    {canUnit &&
                    unit.status !== "DISCARDED" &&
                    unit.status !== "TRANSFUSED" ? (
                      <>
                        <ScreenUnitDialog
                          unitId={unit.id}
                          unitNo={unit.unitNo}
                          current={{
                            hiv: unit.hiv,
                            hbv: unit.hbv,
                            hcv: unit.hcv,
                            vdrl: unit.vdrl,
                            malaria: unit.malaria,
                          }}
                        />
                        <DiscardUnitButton
                          unitId={unit.id}
                          unitNo={unit.unitNo}
                        />
                      </>
                    ) : null}
                  </div>
                </>
              ),
            },
          }
        })}
        emptyState="No units in this view."
      />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-medium">
            <Users className="size-4" /> Donors
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {donors.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No donors registered yet.
              </p>
            ) : (
              donors.map((donor) => (
                <div
                  key={donor.id}
                  className="rounded-md border px-2 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium">{donor.name}</span>
                    <BloodGroupTag group={donor.bloodGroup} />
                    <Badge variant="outline" className="ml-auto text-[10px]">
                      {donor.donorType.toLowerCase()}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    <span className="font-mono">{donor.donorNo}</span> ·{" "}
                    {donor._count.units} unit(s) ·{" "}
                    {formatRelative(donor.createdAt)}
                  </p>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      <p className="text-[11px] text-muted-foreground">
        A unit can only be crossmatched once HIV, HBsAg, anti-HCV, VDRL and
        malaria are all non-reactive. A reactive result quarantines the unit
        automatically.
      </p>
    </div>
  )
}

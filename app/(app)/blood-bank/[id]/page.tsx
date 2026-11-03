import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Droplets } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import {
  BloodGroupTag,
  TransfusionStatusBadge,
  UrgencyBadge,
} from "@/components/pharmacy/status-badges"
import { CrossMatchPanel, MarkTransfusedButton } from "@/components/bloodbank/bloodbank-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { getTransfusionRequest, listIssuableUnits } from "@/lib/queries/bloodbank"
import { logPhiView } from "@/lib/audit/phi"
import { formatDateTime } from "@/lib/format"
import { BLOOD_COMPONENT_LABELS } from "@/lib/validation/pharmacy"

export const metadata: Metadata = { title: "Transfusion request" }
export const dynamic = "force-dynamic"

export default async function TransfusionRequestPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const context = await requirePermission("bloodbank:read", { nextPath: "/blood-bank" })
  const { id } = await params

  const request = await getTransfusionRequest(context, id)
  if (!request) notFound()

  await logPhiView(context, {
    patientId: request.patient.id,
    entityLabel: `transfusion request ${request.requestNo}`,
    path: `/blood-bank/${request.id}`,
  })

  const units = await listIssuableUnits(context, {
    bloodGroup: request.bloodGroup,
    component: request.component,
  })

  const issued = request.crossmatches.filter(
    (crossmatch) => crossmatch.status === "RELEASED"
  ).length
  const open = request.status !== "CANCELLED" && request.status !== "TRANSFUSED"
  const componentLabel =
    BLOOD_COMPONENT_LABELS[request.component as keyof typeof BLOOD_COMPONENT_LABELS] ??
    request.component

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Blood request ${request.requestNo}`}
        description={`${request.unitsRequested} unit(s) of ${componentLabel} · ${issued} issued`}
        icon={Droplets}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Blood bank", href: "/blood-bank" },
          { label: request.requestNo },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/blood-bank">
                <ArrowLeft /> Requests
              </Link>
            </Button>
            {request.status === "ISSUED" && context.can("bloodbank:issue") ? (
              <MarkTransfusedButton requestId={request.id} />
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Units and crossmatch</CardTitle>
            </CardHeader>
            <CardContent>
              <CrossMatchPanel
                requestId={request.id}
                bloodGroup={request.bloodGroup}
                canCrossmatch={open && context.can("bloodbank:crossmatch")}
                canIssue={open && context.can("bloodbank:issue")}
                available={units.map((unit) => ({
                  id: unit.id,
                  unitNo: unit.unitNo,
                  bloodGroup: unit.bloodGroup,
                  component: unit.component,
                  expiresAt: unit.expiresAt,
                  bucket: unit.bucket,
                  storageLocation: unit.storageLocation,
                }))}
                rows={request.crossmatches.map((crossmatch) => ({
                  id: crossmatch.id,
                  status: crossmatch.status,
                  crossmatchedBy: crossmatch.crossmatchedBy,
                  releasedBy: crossmatch.releasedBy,
                  unit: {
                    id: crossmatch.unit.id,
                    unitNo: crossmatch.unit.unitNo,
                    bloodGroup: crossmatch.unit.bloodGroup,
                    component: crossmatch.unit.component,
                    expiresAt: crossmatch.unit.expiresAt,
                    status: crossmatch.unit.status,
                    storageLocation: crossmatch.unit.storageLocation,
                  },
                }))}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Screened units in the bank ({units.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {units.length === 0 ? (
                <p className="text-destructive text-xs">
                  Nothing screened and available for {request.bloodGroup.replace("_", " ")} ·{" "}
                  {componentLabel}. Collect or screen units first.
                </p>
              ) : (
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {units.map((unit) => (
                    <div
                      key={unit.id}
                      className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs"
                    >
                      <span className="font-mono text-[11px]">{unit.unitNo}</span>
                      <BloodGroupTag group={unit.bloodGroup} />
                      <span className="text-muted-foreground ml-auto text-[10px]">
                        exp {unit.expiresAt.toISOString().slice(0, 10)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Request</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5">
                <TransfusionStatusBadge status={request.status} />
                <UrgencyBadge urgency={request.urgency} />
              </div>
              <p className="flex items-center gap-1.5">
                {request.unitsRequested} × {componentLabel}
                <BloodGroupTag group={request.bloodGroup} />
              </p>
              {request.haemoglobin ? (
                <p className="text-muted-foreground">Hb {request.haemoglobin.toString()} g/dL</p>
              ) : null}
              {request.indication ? (
                <p className="text-muted-foreground whitespace-pre-wrap">{request.indication}</p>
              ) : null}
              <p className="text-muted-foreground text-[11px]">
                Raised {formatDateTime(request.requestedAt)}
                {request.requestedBy ? ` by ${request.requestedBy.name}` : ""}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              <Link href={`/patients/${request.patient.id}`} className="font-medium hover:underline">
                {request.patient.firstName} {request.patient.lastName}
              </Link>
              <p className="text-muted-foreground font-mono text-[10px]">{request.patient.mrn}</p>
              <p className="text-muted-foreground capitalize">
                {request.patient.gender.toLowerCase()}
              </p>
              {request.admission ? (
                <Link
                  href={`/ipd/${request.admission.id}`}
                  className="block text-[11px] hover:underline"
                >
                  Inpatient {request.admission.admissionNo}
                </Link>
              ) : null}
              {request.encounter ? (
                <Link
                  href={`/encounters/${request.encounter.id}`}
                  className="block text-[11px] hover:underline"
                >
                  Chart {request.encounter.encounterNo}
                </Link>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

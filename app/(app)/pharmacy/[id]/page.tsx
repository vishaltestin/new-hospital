import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Pill, Printer, Stethoscope } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { CancelPrescriptionButton } from "@/components/pharmacy/cancel-prescription-button"
import { DispensePanel, ReturnDispenseButton } from "@/components/pharmacy/dispense-panel"
import {
  ChargeStatusBadge,
  ControlledBadge,
  DispenseStatusBadge,
  PrescriptionStatusBadge,
} from "@/components/pharmacy/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { getPrescription } from "@/lib/queries/pharmacy"
import { logPhiView } from "@/lib/audit/phi"
import { daysUntil, expiryBucket } from "@/lib/pharmacy/stock"
import { formatCurrency, formatDateTime } from "@/lib/format"
import { DRUG_FORM_LABELS } from "@/lib/validation/pharmacy"

export const metadata: Metadata = { title: "Prescription" }
export const dynamic = "force-dynamic"

export default async function PrescriptionPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const context = await requirePermission("pharmacy:read", { nextPath: "/pharmacy" })
  const { id } = await params

  const prescription = await getPrescription(context, id)
  if (!prescription) notFound()

  await logPhiView(context, {
    patientId: prescription.patient.id,
    entityLabel: `prescription ${prescription.prescriptionNo}`,
    path: `/pharmacy/${prescription.id}`,
  })

  const currency = context.organization?.currency ?? "INR"
  const locale = context.organization?.locale ?? "en-IN"
  const now = new Date()
  const patientName = `${prescription.patient.firstName} ${prescription.patient.lastName}`.trim()
  const closed =
    prescription.status === "CANCELLED" || prescription.status === "DISPENSED"

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Prescription ${prescription.prescriptionNo}`}
        description={`${prescription.progress.totalLines} line(s) · ${prescription.progress.label}`}
        icon={Pill}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Pharmacy", href: "/pharmacy" },
          { label: prescription.prescriptionNo },
        ]}
        actions={
          <>
            {!closed &&
            context.can("prescription:create") &&
            (prescription.prescribedBy?.id === context.userId ||
              context.can("prescription:verify")) ? (
              <CancelPrescriptionButton
                prescriptionId={prescription.id}
                prescriptionNo={prescription.prescriptionNo}
                partiallyDispensed={prescription.items.some(
                  (item) => item.dispensedQuantity > 0
                )}
              />
            ) : null}
            <Button asChild size="sm" variant="outline">
              <Link href={`/print/prescription/${prescription.id}`} target="_blank">
                <Printer /> Print
              </Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href="/pharmacy">
                <ArrowLeft /> Worklist
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Prescribed drugs</CardTitle>
              <div className="flex items-center gap-1.5">
                <PrescriptionStatusBadge status={prescription.status} />
                {prescription.items.some((item) => item.isControlled) ? <ControlledBadge /> : null}
              </div>
            </CardHeader>
            <CardContent>
              <DispensePanel
                prescriptionId={prescription.id}
                currency={currency}
                locale={locale}
                canDispense={context.can("pharmacy:dispense")}
                canControlled={context.can("pharmacy:controlled")}
                disabled={closed}
                disabledReason={
                  prescription.status === "CANCELLED"
                    ? "This prescription was cancelled."
                    : "Already dispensed in full."
                }
                lines={prescription.items.map((item) => ({
                  id: item.id,
                  drugName: item.drugName,
                  strength: item.strength,
                  form: item.form,
                  dose: item.dose,
                  route: item.route,
                  frequency: item.frequency,
                  durationDays: item.durationDays,
                  quantity: item.quantity,
                  dispensedQuantity: item.dispensedQuantity,
                  isControlled: item.isControlled,
                  instructions: item.instructions,
                  unit: item.drug.unit,
                  totalStock: item.totalStock,
                  batches: item.drug.batches.map((batch) => ({
                    id: batch.id,
                    batchNo: batch.batchNo,
                    expiryDate: batch.expiryDate,
                    quantity: batch.quantity,
                    mrp: Number(batch.mrp),
                    bucket: expiryBucket(batch.expiryDate, now),
                    daysToExpiry: daysUntil(batch.expiryDate, now),
                    location: batch.location,
                  })),
                  suggested: item.suggested.allocations,
                  dispenseItems: item.dispenseItems.map((dispenseItem) => ({
                    id: dispenseItem.id,
                    quantity: dispenseItem.quantity,
                    returnedQuantity: dispenseItem.returnedQuantity,
                    batch: dispenseItem.batch,
                    dispense: dispenseItem.dispense,
                  })),
                }))}
              />
            </CardContent>
          </Card>

          {prescription.dispenses.length > 0 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Dispensing history</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {prescription.dispenses.map((dispense) => (
                  <div key={dispense.id} className="rounded-md border p-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px]">{dispense.dispenseNo}</span>
                      <DispenseStatusBadge status={dispense.status} />
                      <ChargeStatusBadge status={dispense.chargeStatus} />
                      <span className="ml-auto tabular-nums">
                        {formatCurrency(dispense.amount, { currency, locale })}
                      </span>
                    </div>
                    <p className="text-muted-foreground mt-0.5 text-[11px]">
                      {formatDateTime(dispense.dispensedAt)}
                      {dispense.dispensedBy ? ` · ${dispense.dispensedBy.name}` : ""}
                    </p>
                    <div className="mt-1 space-y-0.5 text-[11px]">
                      {dispense.items.map((item) => (
                        <p key={item.id}>
                          {item.drug.name} × {item.quantity - item.returnedQuantity}
                          {item.returnedQuantity > 0 ? ` (${item.returnedQuantity} returned)` : ""}{" "}
                          from <span className="font-mono">{item.batch.batchNo}</span>
                        </p>
                      ))}
                    </div>
                    {!closed || dispense.status !== "RETURNED" ? (
                      <div className="mt-1.5">
                        <ReturnDispenseButton
                          dispenseId={dispense.id}
                          canReturn={context.can("pharmacy:return")}
                          items={dispense.items.map((item) => ({
                            id: item.id,
                            label: item.drug.name,
                            quantity: item.quantity,
                            returnedQuantity: item.returnedQuantity,
                            batchNo: item.batch.batchNo,
                          }))}
                        />
                      </div>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              <Link href={`/patients/${prescription.patient.id}`} className="font-medium hover:underline">
                {patientName}
              </Link>
              <p className="text-muted-foreground font-mono text-[10px]">{prescription.patient.mrn}</p>
              <p className="text-muted-foreground capitalize">
                {prescription.patient.gender.toLowerCase()} ·{" "}
                {prescription.patient.bloodGroup.replace("_", " ").toLowerCase()}
              </p>
              {prescription.admission ? (
                <Link
                  href={`/ipd/${prescription.admission.id}`}
                  className="block text-[11px] hover:underline"
                >
                  Inpatient {prescription.admission.admissionNo}
                  {prescription.admission.ward ? ` · ${prescription.admission.ward.name}` : ""}
                </Link>
              ) : null}
              {prescription.encounter ? (
                <Link
                  href={`/encounters/${prescription.encounter.id}`}
                  className="flex items-center gap-1 text-[11px] hover:underline"
                >
                  <Stethoscope className="size-3" /> Chart {prescription.encounter.encounterNo}
                </Link>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Prescriber</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              <p>{prescription.prescribedBy?.name ?? "—"}</p>
              <p className="text-muted-foreground">
                {prescription.doctorProfile?.registrationNo
                  ? `Reg. ${prescription.doctorProfile.registrationNo}`
                  : ""}
              </p>
              <p className="text-muted-foreground text-[11px]">
                Written {formatDateTime(prescription.prescribedAt)}
              </p>
              {prescription.notes ? (
                <p className="text-muted-foreground border-t pt-1.5 whitespace-pre-wrap">
                  {prescription.notes}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Lines</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              {prescription.items.map((item) => (
                <div key={item.id} className="flex justify-between gap-2">
                  <span>
                    {item.drugName}
                    <span className="text-muted-foreground">
                      {" "}
                      · {DRUG_FORM_LABELS[item.form as keyof typeof DRUG_FORM_LABELS] ?? item.form}
                    </span>
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    {item.drug.schedule}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

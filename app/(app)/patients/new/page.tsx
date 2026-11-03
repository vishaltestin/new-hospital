import type { Metadata } from "next"

import { PageHeader } from "@/components/page-header"
import { PatientForm } from "@/components/patients/patient-form"
import { requirePermission } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { peekSequence, SEQUENCE_KEYS } from "@/lib/sequences"

export const metadata: Metadata = { title: "Register patient" }
export const dynamic = "force-dynamic"

export default async function NewPatientPage() {
  const context = await requirePermission("patient:create", {
    nextPath: "/patients/new",
  })

  // Preview the UHID that will be allocated (the real allocation happens
  // atomically inside the create transaction).
  const nextMrn = await peekSequence(prisma, SEQUENCE_KEYS.patientMrn)

  const duplicateCandidates = await prisma.patient.count({
    where: { organizationId: context.organizationId ?? "", deletedAt: null },
  })

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader
        title="Register a patient"
        description={`Creates a permanent medical record number for ${
          context.organizationName ?? "this hospital"
        }. Duplicate detection runs on phone number and date of birth before saving.`}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Patients", href: "/patients" },
          { label: "Register" },
        ]}
      />

      {duplicateCandidates > 0 ? (
        <p className="text-xs text-muted-foreground">
          {duplicateCandidates} existing record
          {duplicateCandidates === 1 ? "" : "s"} will be checked for duplicates.
        </p>
      ) : null}

      <PatientForm nextMrn={nextMrn} />
    </div>
  )
}

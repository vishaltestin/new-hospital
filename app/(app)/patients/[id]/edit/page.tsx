import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { UserPen } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { PatientForm } from "@/components/patients/patient-form"
import { requirePermission } from "@/lib/rbac/guard"
import { getPatient } from "@/lib/queries/patients"

export const metadata: Metadata = { title: "Edit patient" }
export const dynamic = "force-dynamic"

function isoDate(value: Date | null) {
  return value ? value.toISOString().slice(0, 10) : ""
}

export default async function EditPatientPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const context = await requirePermission("patient:update", {
    nextPath: `/patients/${id}/edit`,
  })
  const patient = await getPatient(context, id)
  if (!patient || patient.deletedAt) notFound()

  const name = `${patient.firstName} ${patient.lastName}`

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader
        title={`Edit ${name}`}
        description="Demographic corrections are recorded in the audit trail with the previous values. The UHID never changes."
        icon={UserPen}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Patients", href: "/patients" },
          { label: patient.mrn, href: `/patients/${patient.id}` },
          { label: "Edit" },
        ]}
      />
      <PatientForm
        mode="edit"
        patientId={patient.id}
        mrn={patient.mrn}
        initialValues={{
          firstName: patient.firstName,
          middleName: patient.middleName,
          lastName: patient.lastName,
          dateOfBirth: isoDate(patient.dateOfBirth),
          gender: patient.gender,
          bloodGroup: patient.bloodGroup,
          phone: patient.phone,
          email: patient.email,
          addressLine1: patient.addressLine1,
          city: patient.city,
          state: patient.state,
          postalCode: patient.postalCode,
          nationalIdType: patient.nationalIdType,
          nationalId: patient.nationalId,
          emergencyContactName: patient.emergencyContactName,
          emergencyContactRelation: patient.emergencyContactRelation,
          emergencyContactPhone: patient.emergencyContactPhone,
          notes: patient.notes,
          tags: patient.tags,
        }}
      />
    </div>
  )
}

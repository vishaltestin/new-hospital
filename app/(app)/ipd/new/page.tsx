import type { Metadata } from "next"
import { LogIn } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { AdmitForm } from "@/components/ipd/admit-form"
import { requirePermission } from "@/lib/rbac/guard"
import { listAllocatableBeds } from "@/lib/queries/ipd"
import { listDoctors } from "@/lib/queries/doctors"
import { listDepartments } from "@/lib/queries/admin"
import { prisma } from "@/lib/prisma"

export const metadata: Metadata = { title: "Admit patient" }
export const dynamic = "force-dynamic"

export default async function NewAdmissionPage({
  searchParams,
}: {
  searchParams: Promise<{ patientId?: string; encounterId?: string }>
}) {
  const context = await requirePermission("ipd:admit", { nextPath: "/ipd/new" })
  const { patientId, encounterId } = await searchParams

  const [wards, doctors, departments, patient] = await Promise.all([
    listAllocatableBeds(context),
    listDoctors(context),
    listDepartments(context),
    patientId
      ? prisma.patient.findFirst({
          where: {
            id: patientId,
            organizationId: context.organizationId ?? "",
          },
          select: {
            id: true,
            mrn: true,
            firstName: true,
            lastName: true,
            phone: true,
            dateOfBirth: true,
          },
        })
      : Promise.resolve(null),
  ])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Admit a patient"
        description="Allocates the bed, opens the inpatient chart and writes the opening note in one transaction."
        icon={LogIn}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "IPD", href: "/ipd" },
          { label: "Admit" },
        ]}
      />

      <AdmitForm
        wards={wards}
        doctors={doctors.map((doctor) => ({
          id: doctor.user.id,
          name: doctor.user.name,
        }))}
        departments={departments.map((department) => ({
          id: department.id,
          name: department.name,
        }))}
        currency={context.organization?.currency ?? "INR"}
        locale={context.organization?.locale ?? "en-IN"}
        presetPatient={
          patient
            ? {
                id: patient.id,
                mrn: patient.mrn,
                name: `${patient.firstName} ${patient.lastName}`,
                phone: patient.phone,
                dateOfBirth: patient.dateOfBirth
                  ? patient.dateOfBirth.toISOString().slice(0, 10)
                  : null,
              }
            : null
        }
        encounterId={encounterId}
      />
    </div>
  )
}

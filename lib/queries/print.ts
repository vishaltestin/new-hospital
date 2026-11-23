import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"

/**
 * Data for printable documents. Every lookup is scoped to the caller's
 * organisation; a document id from another tenant simply does not exist.
 */

const letterheadOrgSelect = {
  name: true,
  legalName: true,
  registrationNo: true,
  taxId: true,
  taxNumberLabel: true,
  phone: true,
  email: true,
  website: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  state: true,
  postalCode: true,
  timezone: true,
  locale: true,
  currency: true,
  patientIdLabel: true,
} as const

const letterheadFacilitySelect = {
  name: true,
  registrationNo: true,
  phone: true,
  email: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  state: true,
  postalCode: true,
} as const

const patientSelect = {
  id: true,
  mrn: true,
  firstName: true,
  middleName: true,
  lastName: true,
  gender: true,
  dateOfBirth: true,
  bloodGroup: true,
  phone: true,
  addressLine1: true,
  city: true,
  state: true,
  postalCode: true,
} as const

export async function getInvoiceForPrint(context: SessionContext, id: string) {
  return prisma.invoice.findFirst({
    where: { id, organizationId: context.organizationId ?? "" },
    include: {
      organization: { select: letterheadOrgSelect },
      facility: { select: letterheadFacilitySelect },
      patient: { select: patientSelect },
      encounter: {
        select: {
          encounterNo: true,
          doctorProfile: { select: { user: { select: { name: true } } } },
        },
      },
      admission: {
        select: {
          admissionNo: true,
          admittedAt: true,
          dischargedAt: true,
          ward: { select: { name: true } },
          bed: { select: { code: true } },
          admittingDoctor: { select: { name: true } },
        },
      },
      createdBy: { select: { name: true } },
      items: { orderBy: [{ serviceDate: "asc" }, { createdAt: "asc" }] },
      allocations: {
        orderBy: { createdAt: "asc" },
        include: {
          payment: {
            select: {
              paymentNo: true,
              method: true,
              reference: true,
              receivedAt: true,
              isAdvance: true,
            },
          },
        },
      },
      claims: {
        select: {
          claimNo: true,
          status: true,
          approvedAmount: true,
          policy: { select: { insurerName: true, policyNo: true } },
        },
      },
    },
  })
}

export async function getPrescriptionForPrint(
  context: SessionContext,
  id: string
) {
  return prisma.prescription.findFirst({
    where: { id, organizationId: context.organizationId ?? "" },
    include: {
      organization: { select: letterheadOrgSelect },
      facility: { select: letterheadFacilitySelect },
      patient: { select: patientSelect },
      encounter: {
        select: {
          encounterNo: true,
          chiefComplaint: true,
          diagnoses: {
            where: { resolvedAt: null },
            select: { code: true, description: true, type: true },
            orderBy: { diagnosedAt: "asc" },
          },
          vitals: {
            orderBy: { recordedAt: "desc" },
            take: 1,
            select: {
              temperatureC: true,
              pulse: true,
              systolic: true,
              diastolic: true,
              spo2: true,
              weightKg: true,
            },
          },
        },
      },
      admission: { select: { admissionNo: true } },
      doctorProfile: {
        select: {
          registrationNo: true,
          qualifications: true,
          speciality: true,
          department: { select: { name: true } },
          user: { select: { name: true } },
        },
      },
      prescribedBy: { select: { name: true, designation: true } },
      items: { orderBy: { createdAt: "asc" } },
    },
  })
}

export async function getDischargeForPrint(
  context: SessionContext,
  id: string
) {
  const admission = await prisma.admission.findFirst({
    where: { id, organizationId: context.organizationId ?? "" },
    include: {
      organization: { select: letterheadOrgSelect },
      facility: { select: letterheadFacilitySelect },
      patient: {
        select: {
          ...patientSelect,
          emergencyContactName: true,
          emergencyContactPhone: true,
          emergencyContactRelation: true,
        },
      },
      department: { select: { name: true } },
      ward: { select: { name: true } },
      bed: { select: { code: true } },
      admittingDoctor: { select: { name: true, designation: true } },
      dischargedBy: { select: { name: true, designation: true } },
      assignments: {
        orderBy: { startedAt: "asc" },
        select: {
          startedAt: true,
          endedAt: true,
          bed: { select: { code: true, ward: { select: { name: true } } } },
        },
      },
      diagnoses: {
        orderBy: [{ type: "asc" }, { diagnosedAt: "asc" }],
        select: {
          code: true,
          description: true,
          type: true,
          certainty: true,
          resolvedAt: true,
        },
      },
      clinicalNotes: {
        where: { status: { in: ["SIGNED", "AMENDED"] } },
        orderBy: { createdAt: "asc" },
        select: {
          type: true,
          title: true,
          body: true,
          signedAt: true,
          createdAt: true,
          author: { select: { name: true } },
        },
      },
      vitals: {
        orderBy: { recordedAt: "asc" },
        select: {
          recordedAt: true,
          temperatureC: true,
          pulse: true,
          respRate: true,
          systolic: true,
          diastolic: true,
          spo2: true,
        },
      },
      orders: {
        where: { type: "LAB" },
        select: {
          labItems: {
            where: { status: { in: ["RESULTED", "VERIFIED"] } },
            orderBy: { resultedAt: "asc" },
            select: {
              testName: true,
              value: true,
              valueText: true,
              unit: true,
              refLow: true,
              refHigh: true,
              refText: true,
              flag: true,
              resultedAt: true,
            },
          },
        },
      },
      prescriptions: {
        where: { status: { not: "CANCELLED" } },
        orderBy: { prescribedAt: "desc" },
        select: {
          prescriptionNo: true,
          prescribedAt: true,
          items: {
            select: {
              drugName: true,
              strength: true,
              form: true,
              dose: true,
              route: true,
              frequency: true,
              durationDays: true,
              instructions: true,
            },
          },
        },
      },
    },
  })
  if (!admission) return null

  const surgeries = await prisma.surgicalCase.findMany({
    where: {
      admissionId: admission.id,
      status: { in: ["COMPLETED", "IN_PROGRESS", "SCHEDULED"] },
    },
    orderBy: { plannedStart: "asc" },
    select: {
      caseNo: true,
      procedureName: true,
      status: true,
      plannedStart: true,
      actualStart: true,
      anaesthesiaType: true,
      surgeon: { select: { name: true } },
    },
  })

  return { admission, surgeries }
}

// ─── Diagnostic reports ──────────────────────────────────────────────────────

/**
 * Who may print a diagnostic report:
 *  - staff holding the module's read permission, within their organisation —
 *    they see every line, with unverified ones marked provisional;
 *  - the patient themself through the portal — verified lines only, exactly
 *    what the portal results page shows.
 */
function reportAudience(context: SessionContext, staffPermission: string) {
  if (context.can(staffPermission)) return "staff" as const
  if (context.can("portal:access")) return "patient" as const
  return null
}

export async function getLabReportForPrint(context: SessionContext, orderId: string) {
  const audience = reportAudience(context, "lab:read")
  if (!audience) return null
  const order = await prisma.clinicalOrder.findFirst({
    where: {
      id: orderId,
      type: "LAB",
      ...(audience === "staff"
        ? { organizationId: context.organizationId ?? "" }
        : { patient: { userId: context.userId }, labItems: { some: { status: "VERIFIED" } } }),
    },
    include: {
      organization: { select: letterheadOrgSelect },
      facility: { select: letterheadFacilitySelect },
      patient: { select: patientSelect },
      orderedBy: { select: { name: true, designation: true } },
      encounter: { select: { encounterNo: true } },
      admission: {
        select: { admissionNo: true, ward: { select: { name: true } }, bed: { select: { code: true } } },
      },
      sample: {
        select: { sampleNo: true, specimen: true, collectedAt: true, receivedAt: true, status: true },
      },
      labItems: {
        where: audience === "patient" ? { status: "VERIFIED" } : { status: { not: "CANCELLED" } },
        orderBy: [{ category: "asc" }, { testName: "asc" }],
        select: {
          id: true,
          testCode: true,
          testName: true,
          category: true,
          specimen: true,
          resultKind: true,
          unit: true,
          refLow: true,
          refHigh: true,
          refText: true,
          status: true,
          value: true,
          valueText: true,
          flag: true,
          remarks: true,
          resultedAt: true,
          verifiedAt: true,
          verifiedBy: { select: { name: true, designation: true } },
        },
      },
    },
  })
  return order ? { ...order, audience } : null
}

export async function getImagingReportForPrint(context: SessionContext, studyId: string) {
  const audience = reportAudience(context, "radiology:read")
  if (!audience) return null
  const study = await prisma.radiologyStudy.findFirst({
    where: {
      id: studyId,
      ...(audience === "staff"
        ? { order: { organizationId: context.organizationId ?? "" } }
        : { order: { patient: { userId: context.userId } }, reportedAt: { not: null } }),
    },
    include: {
      performedBy: { select: { name: true } },
      reportedBy: { select: { name: true, designation: true } },
      order: {
        include: {
          organization: { select: letterheadOrgSelect },
          facility: { select: letterheadFacilitySelect },
          patient: { select: patientSelect },
          orderedBy: { select: { name: true, designation: true } },
          encounter: { select: { encounterNo: true } },
          admission: {
            select: { admissionNo: true, ward: { select: { name: true } }, bed: { select: { code: true } } },
          },
        },
      },
    },
  })
  return study ? { ...study, audience } : null
}

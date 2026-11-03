"use server"

import { revalidatePath } from "next/cache"

import { prisma } from "@/lib/prisma"
import { protectedAction } from "@/lib/rbac/guard"
import { consumeSequence, SEQUENCE_KEYS } from "@/lib/sequences"
import {
  patientCreateSchema,
  patientUpdateSchema,
  type PatientCreateInput,
  type PatientUpdateInput,
} from "@/lib/validation/patient"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { AuditAction } from "@/generated/prisma/enums"

export interface CreatePatientResult {
  id: string
  mrn: string
}

/**
 * Registers a patient and allocates their UHID inside a single transaction, so
 * a failed insert can never burn a number.
 */
export const createPatient = protectedAction<
  PatientCreateInput & { allowDuplicate?: boolean },
  CreatePatientResult
>("patient:create", async (context, input) => {
  const parsed = patientCreateSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const data = parsed.data

  // Duplicate detection: same phone number, or same name + date of birth.
  const duplicate = await prisma.patient.findFirst({
    where: {
      organizationId: context.organizationId ?? "",
      deletedAt: null,
      OR: [
        ...(data.phone ? [{ phone: data.phone }] : []),
        ...(data.dateOfBirth
          ? [
              {
                firstName: { equals: data.firstName },
                lastName: { equals: data.lastName },
                dateOfBirth: new Date(data.dateOfBirth),
              },
            ]
          : []),
      ],
    },
    select: {
      id: true,
      mrn: true,
      firstName: true,
      lastName: true,
      phone: true,
    },
  })

  if (duplicate && !input.allowDuplicate) {
    return actionError(
      `A possible duplicate exists — ${duplicate.firstName} ${duplicate.lastName} (${duplicate.mrn}${
        duplicate.phone ? `, ${duplicate.phone}` : ""
      }).`,
      { code: "CONFLICT", fieldErrors: {} }
    )
  }

  const patient = await prisma.$transaction(async (tx) => {
    const sequence = await consumeSequence(tx, SEQUENCE_KEYS.patientMrn)

    return tx.patient.create({
      data: {
        organizationId: context.organizationId ?? "",
        facilityId: context.facilityId,
        mrn: sequence.formatted,
        firstName: data.firstName,
        middleName: data.middleName,
        lastName: data.lastName,
        dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
        gender: data.gender,
        bloodGroup: data.bloodGroup,
        phone: data.phone,
        email: data.email,
        addressLine1: data.addressLine1,
        city: data.city,
        state: data.state,
        postalCode: data.postalCode,
        nationalIdType: data.nationalIdType,
        nationalId: data.nationalId,
        emergencyContactName: data.emergencyContactName,
        emergencyContactRelation: data.emergencyContactRelation,
        emergencyContactPhone: data.emergencyContactPhone,
        notes: data.notes,
        tags: data.tags,
        registeredById: context.userId,
      },
      select: { id: true, mrn: true },
    })
  })

  revalidatePath("/patients")
  revalidatePath("/dashboard")

  return actionOk(patient, `Patient registered with ${patient.mrn}`)
})

export const updatePatient = protectedAction<
  PatientUpdateInput,
  CreatePatientResult
>("patient:update", async (_context, input) => {
  const parsed = patientUpdateSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const { id, ...rest } = parsed.data

  const existing = await prisma.patient.findUnique({
    where: { id },
    select: { id: true },
  })
  if (!existing) return actionError("Patient not found.", { code: "NOT_FOUND" })

  const updated = await prisma.patient.update({
    where: { id },
    data: {
      firstName: rest.firstName,
      middleName: rest.middleName,
      lastName: rest.lastName,
      dateOfBirth: rest.dateOfBirth ? new Date(rest.dateOfBirth) : undefined,
      gender: rest.gender,
      bloodGroup: rest.bloodGroup,
      phone: rest.phone,
      email: rest.email,
      addressLine1: rest.addressLine1,
      city: rest.city,
      state: rest.state,
      postalCode: rest.postalCode,
      nationalIdType: rest.nationalIdType,
      nationalId: rest.nationalId,
      emergencyContactName: rest.emergencyContactName,
      emergencyContactRelation: rest.emergencyContactRelation,
      emergencyContactPhone: rest.emergencyContactPhone,
      notes: rest.notes,
      tags: rest.tags,
    },
    select: { id: true, mrn: true },
  })

  revalidatePath("/patients")
  revalidatePath(`/patients/${id}`)

  return actionOk(updated, "Patient record updated.")
})

export const archivePatient = protectedAction<{ id: string }, null>(
  "patient:delete",
  async (_context, input) => {
    const patient = await prisma.patient.findUnique({ where: { id: input.id } })
    if (!patient)
      return actionError("Patient not found.", { code: "NOT_FOUND" })

    await prisma.patient.update({
      where: { id: input.id },
      data: { status: "INACTIVE", isActive: false, deletedAt: new Date() },
    })

    revalidatePath("/patients")
    return actionOk(null, "Patient record archived.")
  }
)

/**
 * Explicit PHI access log. Reading a patient chart is a regulated event in most
 * jurisdictions, so it is recorded separately from the write audit trail.
 */
export const recordPatientAccess = protectedAction<{ patientId: string }, null>(
  "patient:read",
  async (context, input) => {
    await prisma.auditLog.create({
      data: {
        actorId: context.userId,
        actorEmail: context.email,
        actorName: context.name,
        actorRoles: context.roles.map((role) => role.slug).join(","),
        organizationId: context.organizationId,
        facilityId: context.facilityId,
        action: AuditAction.READ,
        entity: "Patient",
        entityId: input.patientId,
        summary: "Viewed patient record",
        isPhiAccess: true,
        path: `/patients/${input.patientId}`,
      },
    })

    return actionOk(null)
  }
)

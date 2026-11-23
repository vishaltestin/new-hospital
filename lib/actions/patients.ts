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
import { withTx } from "@/lib/db/tx"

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
  const findDuplicate = (db: Pick<typeof prisma, "patient">) =>
    db.patient.findFirst({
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

  const duplicateError = (
    duplicate: NonNullable<Awaited<ReturnType<typeof findDuplicate>>>
  ) =>
    actionError(
      `A possible duplicate exists — ${duplicate.firstName} ${duplicate.lastName} (${duplicate.mrn}${
        duplicate.phone ? `, ${duplicate.phone}` : ""
      }).`,
      { code: "CONFLICT", fieldErrors: {} }
    )

  // Fast path: most duplicates are caught before any lock is taken.
  const duplicate = await findDuplicate(prisma)
  if (duplicate && !input.allowDuplicate) return duplicateError(duplicate)

  class DuplicateFound extends Error {
    constructor(
      readonly record: NonNullable<Awaited<ReturnType<typeof findDuplicate>>>
    ) {
      super("duplicate")
    }
  }

  let patient: { id: string; mrn: string }
  try {
    patient = await withTx(async (tx) => {
      // Reserving the UHID first serialises registrations, so the duplicate
      // check below sees anyone registered a moment ago by another desk.
      const sequence = await consumeSequence(tx, SEQUENCE_KEYS.patientMrn)
      if (!input.allowDuplicate) {
        const raced = await findDuplicate(tx)
        if (raced) throw new DuplicateFound(raced)
      }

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
  } catch (error) {
    if (error instanceof DuplicateFound) return duplicateError(error.record)
    throw error
  }

  revalidatePath("/patients")
  revalidatePath("/dashboard")

  return actionOk(patient, `Patient registered with ${patient.mrn}`)
})

/** Optional fields an edit form may legitimately clear back to empty. */
const CLEARABLE_FIELDS = [
  "middleName",
  "phone",
  "email",
  "addressLine1",
  "city",
  "state",
  "postalCode",
  "nationalIdType",
  "nationalId",
  "emergencyContactName",
  "emergencyContactRelation",
  "emergencyContactPhone",
  "notes",
  "tags",
] as const

export const updatePatient = protectedAction<
  PatientUpdateInput,
  CreatePatientResult
>("patient:update", async (context, input) => {
  const parsed = patientUpdateSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const { id, ...rest } = parsed.data

  const existing = await prisma.patient.findFirst({
    where: {
      id,
      organizationId: context.organizationId ?? "",
      deletedAt: null,
    },
    select: { id: true },
  })
  if (!existing) return actionError("Patient not found.", { code: "NOT_FOUND" })

  // The schema maps blank strings to undefined, which Prisma reads as "leave
  // unchanged". When the caller sent the key, a blank value means "clear it".
  const cleared: Record<string, string | null> = {}
  for (const field of CLEARABLE_FIELDS) {
    if (field in input)
      cleared[field] = (rest[field] as string | undefined) || null
  }

  if (cleared.phone) {
    const clash = await prisma.patient.findFirst({
      where: {
        organizationId: context.organizationId ?? "",
        deletedAt: null,
        phone: cleared.phone,
        id: { not: id },
      },
      select: { mrn: true, firstName: true, lastName: true },
    })
    // Families often share a number, so this is informational rather than a block.
    if (clash && !(input as { allowDuplicate?: boolean }).allowDuplicate) {
      return actionError(
        `${clash.firstName} ${clash.lastName} (${clash.mrn}) already uses this phone number.`,
        { code: "CONFLICT", fieldErrors: {} }
      )
    }
  }

  const updated = await prisma.patient.update({
    where: { id },
    data: {
      firstName: rest.firstName,
      lastName: rest.lastName,
      dateOfBirth:
        "dateOfBirth" in input
          ? rest.dateOfBirth
            ? new Date(rest.dateOfBirth)
            : null
          : undefined,
      gender: rest.gender,
      bloodGroup: rest.bloodGroup,
      ...cleared,
    },
    select: { id: true, mrn: true },
  })

  revalidatePath("/patients")
  revalidatePath(`/patients/${id}`)

  return actionOk(updated, "Patient record updated.")
})

/**
 * Soft-archives a record. Clinical history is retained (it is a legal record);
 * the patient simply drops out of lists, search and new bookings.
 */
export const archivePatient = protectedAction<
  { id: string; reason?: string },
  null
>("patient:delete", async (context, input) => {
  const patient = await prisma.patient.findFirst({
    where: { id: input.id, organizationId: context.organizationId ?? "" },
    select: { id: true, deletedAt: true, notes: true },
  })
  if (!patient || patient.deletedAt)
    return actionError("Patient not found.", { code: "NOT_FOUND" })

  const [admitted, upcoming, unpaid] = await Promise.all([
    prisma.admission.count({
      where: { patientId: input.id, status: "ADMITTED" },
    }),
    prisma.appointment.count({
      where: {
        patientId: input.id,
        status: { in: ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"] },
      },
    }),
    prisma.invoice.count({
      where: {
        patientId: input.id,
        status: { in: ["ISSUED", "PARTIALLY_PAID"] },
        balanceAmount: { gt: 0 },
      },
    }),
  ])
  const blockers = [
    admitted ? "is currently admitted" : null,
    upcoming
      ? `has ${upcoming} open appointment${upcoming === 1 ? "" : "s"}`
      : null,
    unpaid ? `has ${unpaid} unsettled invoice${unpaid === 1 ? "" : "s"}` : null,
  ].filter(Boolean)
  if (blockers.length > 0) {
    return actionError(
      `This patient ${blockers.join(", ")}. Resolve that before archiving.`,
      {
        code: "CONFLICT",
      }
    )
  }

  await prisma.patient.update({
    where: { id: input.id },
    data: {
      status: "INACTIVE",
      isActive: false,
      deletedAt: new Date(),
      // Appended, never overwritten: the existing notes are part of the record.
      notes: [
        patient.notes?.trim(),
        `[Archived ${new Date().toISOString().slice(0, 10)}] ${input.reason?.trim().slice(0, 500) || "No reason given"}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
  })

  revalidatePath("/patients")
  revalidatePath(`/patients/${input.id}`)
  revalidatePath("/dashboard")
  return actionOk(null, "Patient record archived.")
})

/** Brings an archived record back into active use. */
export const restorePatient = protectedAction<{ id: string }, null>(
  "patient:delete",
  async (context, input) => {
    const patient = await prisma.patient.findFirst({
      where: { id: input.id, organizationId: context.organizationId ?? "" },
      select: { id: true, deletedAt: true, status: true },
    })
    if (!patient)
      return actionError("Patient not found.", { code: "NOT_FOUND" })
    if (!patient.deletedAt && patient.status === "ACTIVE")
      return actionOk(null, "Record is already active.")

    await prisma.patient.update({
      where: { id: input.id },
      data: { status: "ACTIVE", isActive: true, deletedAt: null },
    })

    revalidatePath("/patients")
    revalidatePath(`/patients/${input.id}`)
    return actionOk(null, "Patient record restored.")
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

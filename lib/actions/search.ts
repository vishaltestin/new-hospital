"use server"

import { authenticatedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { actionOk } from "@/lib/result"
import { patientSearchWhere } from "@/lib/search/patients"

export interface PatientHit {
  id: string
  mrn: string
  name: string
  phone: string | null
  gender: string
  age: number | null
  bloodGroup: string | null
}

/**
 * Global ⌘K lookup. Patient records are only returned to sessions that hold
 * `patient:read`; anyone else gets an empty list rather than an error, so the
 * palette still works for navigation.
 */
export const globalSearch = authenticatedAction<
  { q: string },
  { patients: PatientHit[] }
>(async (context, input) => {
  const term = (input.q ?? "").trim()
  if (term.length < 2 || !context.can("patient:read")) {
    return actionOk({ patients: [] })
  }

  const rows = await prisma.patient.findMany({
    where: patientSearchWhere(context.organizationId ?? "", term),
    orderBy: { registeredAt: "desc" },
    take: 7,
    select: {
      id: true,
      mrn: true,
      firstName: true,
      lastName: true,
      phone: true,
      gender: true,
      dateOfBirth: true,
      bloodGroup: true,
    },
  })

  const now = Date.now()
  return actionOk({
    patients: rows.map((row) => ({
      id: row.id,
      mrn: row.mrn,
      name: `${row.firstName} ${row.lastName}`.trim(),
      phone: row.phone,
      gender: row.gender,
      age: row.dateOfBirth
        ? Math.floor((now - row.dateOfBirth.getTime()) / (365.25 * 86_400_000))
        : null,
      bloodGroup: row.bloodGroup,
    })),
  })
})

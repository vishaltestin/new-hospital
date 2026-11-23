import type { Prisma } from "@/generated/prisma/client"

/**
 * Patient lookup filter shared by the booking picker and the global search.
 *
 * Each whitespace-separated term must match *some* identifying field, so
 * "divya shah", "shah 98100" and "UH-2026-00024" all find the same record —
 * the old single-term `contains` could never match a full name.
 */
export function patientSearchWhere(
  organizationId: string,
  rawTerm: string
): Prisma.PatientWhereInput {
  const terms = rawTerm.trim().split(/\s+/).filter(Boolean).slice(0, 4)
  return {
    organizationId,
    deletedAt: null,
    AND: terms.map((term) => ({
      OR: [
        { mrn: { contains: term } },
        { firstName: { contains: term } },
        { lastName: { contains: term } },
        { phone: { contains: term } },
        { email: { contains: term } },
      ],
    })),
  }
}

import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import type { PatientListQuery } from "@/lib/validation/patient"
import type { Prisma } from "@/generated/prisma/client"

const SORTABLE = {
  registeredAt: "registeredAt",
  firstName: "firstName",
  lastName: "lastName",
  mrn: "mrn",
  dateOfBirth: "dateOfBirth",
} as const

export type PatientSortKey = keyof typeof SORTABLE

function buildWhere(
  context: SessionContext,
  query: PatientListQuery
): Prisma.PatientWhereInput {
  const where: Prisma.PatientWhereInput = {
    organizationId: context.organizationId ?? "",
    deletedAt: null,
  }

  if (query.status) where.status = query.status
  if (query.gender) where.gender = query.gender

  if (query.q) {
    const term = query.q.trim()
    where.OR = [
      { mrn: { contains: term } },
      { firstName: { contains: term } },
      { lastName: { contains: term } },
      { phone: { contains: term } },
      { email: { contains: term } },
    ]
  }

  return where
}

export async function listPatients(
  context: SessionContext,
  query: PatientListQuery
) {
  const where = buildWhere(context, query)
  const sortKey = (
    query.sort in SORTABLE ? query.sort : "registeredAt"
  ) as PatientSortKey

  const [rows, total] = await prisma.$transaction([
    prisma.patient.findMany({
      where,
      orderBy: { [SORTABLE[sortKey]]: query.dir },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        mrn: true,
        firstName: true,
        lastName: true,
        dateOfBirth: true,
        gender: true,
        bloodGroup: true,
        phone: true,
        email: true,
        status: true,
        registeredAt: true,
        tags: true,
      },
    }),
    prisma.patient.count({ where }),
  ])

  return {
    rows,
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount: Math.max(1, Math.ceil(total / query.pageSize)),
  }
}

export async function getPatient(context: SessionContext, id: string) {
  return prisma.patient.findFirst({
    where: { id, organizationId: context.organizationId ?? "" },
    include: {
      registeredBy: { select: { id: true, name: true, designation: true } },
      facility: { select: { id: true, name: true } },
    },
  })
}

export async function getPatientStats(context: SessionContext) {
  const organizationId = context.organizationId ?? ""
  const startOfMonth = new Date()
  startOfMonth.setDate(1)
  startOfMonth.setHours(0, 0, 0, 0)

  const [total, active, registeredThisMonth, byGender] = await Promise.all([
    prisma.patient.count({ where: { organizationId, deletedAt: null } }),
    prisma.patient.count({
      where: { organizationId, deletedAt: null, status: "ACTIVE" },
    }),
    prisma.patient.count({
      where: {
        organizationId,
        deletedAt: null,
        registeredAt: { gte: startOfMonth },
      },
    }),
    prisma.patient.groupBy({
      by: ["gender"],
      where: { organizationId, deletedAt: null },
      _count: { _all: true },
    }),
  ])

  return { total, active, registeredThisMonth, byGender }
}

export async function getRecentPatients(context: SessionContext, take = 5) {
  return prisma.patient.findMany({
    where: { organizationId: context.organizationId ?? "", deletedAt: null },
    orderBy: { registeredAt: "desc" },
    take,
    select: {
      id: true,
      mrn: true,
      firstName: true,
      lastName: true,
      gender: true,
      registeredAt: true,
      status: true,
    },
  })
}

/** Registrations per month for the dashboard trend chart. */
export async function getRegistrationTrend(
  context: SessionContext,
  months = 6
) {
  const organizationId = context.organizationId ?? ""
  const start = new Date()
  start.setMonth(start.getMonth() - (months - 1))
  start.setDate(1)
  start.setHours(0, 0, 0, 0)

  const rows = await prisma.patient.findMany({
    where: { organizationId, deletedAt: null, registeredAt: { gte: start } },
    select: { registeredAt: true },
  })

  const buckets: { month: string; label: string; registrations: number }[] = []
  for (let index = 0; index < months; index += 1) {
    const date = new Date(start)
    date.setMonth(start.getMonth() + index)
    buckets.push({
      month: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: date.toLocaleDateString("en-IN", { month: "short" }),
      registrations: 0,
    })
  }

  for (const row of rows) {
    const key = `${row.registeredAt.getFullYear()}-${String(row.registeredAt.getMonth() + 1).padStart(2, "0")}`
    const bucket = buckets.find((candidate) => candidate.month === key)
    if (bucket) bucket.registrations += 1
  }

  return buckets
}

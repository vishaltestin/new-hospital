import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import type { Prisma } from "@/generated/prisma/client"

// ─── Users ───────────────────────────────────────────────────────────────────

export interface UserListQuery {
  q?: string
  status?: "INVITED" | "ACTIVE" | "SUSPENDED" | "INACTIVE"
  roleId?: string
  page: number
  pageSize: number
}

export async function listUsers(context: SessionContext, query: UserListQuery) {
  const where: Prisma.UserWhereInput = {
    organizationId: context.organizationId ?? "",
    deletedAt: null,
  }

  if (query.status) where.status = query.status
  if (query.roleId) where.roles = { some: { roleId: query.roleId } }
  if (query.q) {
    const term = query.q.trim()
    where.OR = [
      { name: { contains: term } },
      { email: { contains: term } },
      { employeeCode: { contains: term } },
      { designation: { contains: term } },
    ]
  }

  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        employeeCode: true,
        designation: true,
        speciality: true,
        status: true,
        lastLoginAt: true,
        createdAt: true,
        twoFactorEnabled: true,
        department: { select: { id: true, name: true } },
        roles: {
          select: {
            scope: true,
            departmentId: true,
            role: { select: { id: true, name: true, slug: true, color: true } },
          },
        },
      },
    }),
    prisma.user.count({ where }),
  ])

  return {
    rows,
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount: Math.max(1, Math.ceil(total / query.pageSize)),
  }
}

export async function getStaffStats(context: SessionContext) {
  const organizationId = context.organizationId ?? ""

  const [total, active, suspended, byRole] = await Promise.all([
    prisma.user.count({ where: { organizationId, deletedAt: null } }),
    prisma.user.count({
      where: { organizationId, deletedAt: null, status: "ACTIVE" },
    }),
    prisma.user.count({
      where: { organizationId, deletedAt: null, status: "SUSPENDED" },
    }),
    prisma.userRole.groupBy({
      by: ["roleId"],
      _count: { _all: true },
    }),
  ])

  const roles = await prisma.role.findMany({
    where: { id: { in: byRole.map((entry) => entry.roleId) } },
    select: { id: true, name: true, color: true, slug: true },
  })

  return {
    total,
    active,
    suspended,
    byRole: byRole
      .map((entry) => {
        const role = roles.find((candidate) => candidate.id === entry.roleId)
        return {
          roleId: entry.roleId,
          name: role?.name ?? "Unknown",
          color: role?.color ?? "slate",
          count: entry._count._all,
        }
      })
      .sort((a, b) => b.count - a.count),
  }
}

// ─── Roles & permissions ─────────────────────────────────────────────────────

export async function listRoles() {
  return prisma.role.findMany({
    orderBy: [{ priority: "asc" }, { name: "asc" }],
    include: {
      _count: { select: { users: true, permissions: true } },
    },
  })
}

export async function getRoleWithPermissions(roleId: string) {
  return prisma.role.findUnique({
    where: { id: roleId },
    include: {
      permissions: { include: { permission: true } },
      users: {
        include: {
          user: { select: { id: true, name: true, email: true, image: true } },
        },
        take: 20,
      },
      _count: { select: { users: true, permissions: true } },
    },
  })
}

// ─── Audit trail ─────────────────────────────────────────────────────────────

export interface AuditListQuery {
  q?: string
  action?: string
  entity?: string
  actorId?: string
  phiOnly?: boolean
  page: number
  pageSize: number
}

export async function listAuditEntries(
  context: SessionContext,
  query: AuditListQuery
) {
  const where: Prisma.AuditLogWhereInput = {}

  if (context.organizationId) where.organizationId = context.organizationId
  if (query.action)
    where.action = query.action as Prisma.EnumAuditActionFilter["equals"]
  if (query.entity) where.entity = query.entity
  if (query.actorId) where.actorId = query.actorId
  if (query.phiOnly) where.isPhiAccess = true

  if (query.q) {
    const term = query.q.trim()
    where.OR = [
      { summary: { contains: term } },
      { actorEmail: { contains: term } },
      { actorName: { contains: term } },
      { entityId: { contains: term } },
    ]
  }

  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        actor: { select: { id: true, name: true, image: true } },
      },
    }),
    prisma.auditLog.count({ where }),
  ])

  return {
    rows,
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount: Math.max(1, Math.ceil(total / query.pageSize)),
  }
}

export async function getAuditFacets(context: SessionContext) {
  // Facets cover the last 180 days: the audit log is the fastest-growing table
  // and grouping all of it on every page view does not scale.
  const since = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000)
  const where = {
    ...(context.organizationId ? { organizationId: context.organizationId } : {}),
    createdAt: { gte: since },
  }

  const [byAction, entities] = await Promise.all([
    prisma.auditLog.groupBy({ by: ["action"], where, _count: { _all: true } }),
    prisma.auditLog.findMany({
      where,
      select: { entity: true },
      distinct: ["entity"],
      orderBy: { entity: "asc" },
    }),
  ])

  return {
    byAction: byAction.map((entry) => ({
      action: entry.action,
      count: entry._count._all,
    })),
    entities: entities.map((entry) => entry.entity),
  }
}

// ─── Departments & facilities ────────────────────────────────────────────────

export async function listDepartments(context: SessionContext) {
  return prisma.department.findMany({
    where: { facilityId: context.facilityId ?? undefined },
    orderBy: [{ type: "asc" }, { name: "asc" }],
    include: {
      facility: { select: { id: true, name: true } },
      _count: { select: { users: true } },
    },
  })
}

export async function listFacilities(context: SessionContext) {
  return prisma.facility.findMany({
    where: { organizationId: context.organizationId ?? "" },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true, type: true, isActive: true },
  })
}

export async function getOrganization(context: SessionContext) {
  return prisma.organization.findUnique({
    where: { id: context.organizationId ?? "" },
    include: {
      settings: { orderBy: [{ group: "asc" }, { sortOrder: "asc" }] },
      _count: { select: { facilities: true, users: true, patients: true } },
    },
  })
}

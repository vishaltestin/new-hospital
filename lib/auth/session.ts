import { cache } from "react"

import { auth } from "@/lib/auth/auth"
import { prisma } from "@/lib/prisma"

export interface RoleSummary {
  id: string
  slug: string
  name: string
  color: string
  scope: "ALL" | "DEPARTMENT" | "OWN"
}

export interface SessionContext {
  userId: string
  name: string
  email: string
  image: string | null
  employeeCode: string | null
  designation: string | null
  departmentId: string | null
  departmentName: string | null
  facilityId: string | null
  facilityName: string | null
  organizationId: string | null
  organizationName: string | null
  organization: {
    currency: string
    currencySymbol: string
    locale: string
    timezone: string
    patientIdLabel: string
  } | null
  roles: RoleSummary[]
  permissions: string[]
  isSuperAdmin: boolean
  /** Highest scope the user holds for a given permission key. */
  scopeFor: (permission: string) => "ALL" | "DEPARTMENT" | "OWN"
  can: (permission: string) => boolean
  canAny: (permissions: string[]) => boolean
}

const SCOPE_RANK = { OWN: 1, DEPARTMENT: 2, ALL: 3 } as const

/**
 * Loads the signed-in user with roles, permissions and organisation context.
 *
 * Memoised per request with React `cache`, so a page can call it in the layout,
 * the page and every guard without issuing duplicate queries. Permissions are
 * read fresh from the database on each request — role edits take effect
 * immediately and deactivated accounts are rejected.
 */
export const getSessionContext = cache(
  async (): Promise<SessionContext | null> => {
    const session = await auth()
    if (!session?.user?.id) return null

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
        department: { select: { id: true, name: true } },
        facility: { select: { id: true, name: true } },
        organization: {
          select: {
            id: true,
            name: true,
            currency: true,
            currencySymbol: true,
            locale: true,
            timezone: true,
            patientIdLabel: true,
          },
        },
      },
    })

    if (!user || !user.isActive || user.deletedAt || user.status !== "ACTIVE") {
      return null
    }

    // Token revocation: bumping tokenVersion invalidates every issued JWT.
    if ((session.user.tokenVersion ?? 0) !== user.tokenVersion) {
      return null
    }

    const activeRoles = user.roles.filter((entry) => entry.role.isActive)

    const scopeByPermission = new Map<string, "ALL" | "DEPARTMENT" | "OWN">()
    for (const assignment of activeRoles) {
      for (const rolePermission of assignment.role.permissions) {
        const key = rolePermission.permission.key
        const current = scopeByPermission.get(key)
        if (!current || SCOPE_RANK[assignment.scope] > SCOPE_RANK[current]) {
          scopeByPermission.set(key, assignment.scope)
        }
      }
    }

    const permissions = [...scopeByPermission.keys()]

    const scopeFor = (permission: string) =>
      scopeByPermission.get(permission) ?? "OWN"

    return {
      userId: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      employeeCode: user.employeeCode,
      designation: user.designation,
      departmentId: user.department?.id ?? null,
      departmentName: user.department?.name ?? null,
      facilityId: user.facility?.id ?? user.facilityId ?? null,
      facilityName: user.facility?.name ?? null,
      organizationId: user.organization?.id ?? user.organizationId ?? null,
      organizationName: user.organization?.name ?? null,
      organization: user.organization
        ? {
            currency: user.organization.currency,
            currencySymbol: user.organization.currencySymbol,
            locale: user.organization.locale,
            timezone: user.organization.timezone,
            patientIdLabel: user.organization.patientIdLabel,
          }
        : null,
      roles: activeRoles.map((entry) => ({
        id: entry.role.id,
        slug: entry.role.slug,
        name: entry.role.name,
        color: entry.role.color,
        scope: entry.scope,
      })),
      permissions,
      isSuperAdmin: activeRoles.some(
        (entry) => entry.role.slug === "super-admin"
      ),
      scopeFor,
      can: (permission: string) => scopeByPermission.has(permission),
      canAny: (keys: string[]) =>
        keys.some((key) => scopeByPermission.has(key)),
    }
  }
)

export type { SessionContext as Session }

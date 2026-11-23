"use server"

import { revalidatePath } from "next/cache"

import { prisma } from "@/lib/prisma"
import { protectedAction } from "@/lib/rbac/guard"
import { isPermissionKey } from "@/lib/rbac/permissions"
import {
  createRoleSchema,
  departmentSchema,
  updateRolePermissionsSchema,
  type CreateRoleInput,
} from "@/lib/validation/role"
import { organizationProfileSchema } from "@/lib/validation/settings"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { withTx } from "@/lib/db/tx"

// ─── Roles ───────────────────────────────────────────────────────────────────

export const createRole = protectedAction<CreateRoleInput, { id: string }>(
  "role:create",
  async (context, input) => {
    const parsed = createRoleSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const data = parsed.data
    const unknown = data.permissions.filter((key) => !isPermissionKey(key))
    if (unknown.length > 0) {
      return actionError(`Unknown permissions: ${unknown.join(", ")}`, {
        code: "VALIDATION",
      })
    }

    const clash = await prisma.role.findFirst({
      where: { OR: [{ slug: data.slug }, { name: data.name }] },
      select: { id: true },
    })
    if (clash) {
      return actionError("A role with this name or slug already exists.", {
        code: "CONFLICT",
      })
    }

    const permissions = await prisma.permission.findMany({
      where: { key: { in: data.permissions } },
      select: { id: true },
    })

    const role = await prisma.role.create({
      data: {
        name: data.name,
        slug: data.slug,
        description: data.description || null,
        color: data.color,
        priority: data.priority,
        isSystem: false,
        permissions: {
          create: permissions.map((permission) => ({
            permissionId: permission.id,
            grantedById: context.userId,
          })),
        },
      },
      select: { id: true },
    })

    revalidatePath("/admin/roles")
    return actionOk(role, "Role created.")
  }
)

export const updateRolePermissions = protectedAction<
  { roleId: string; permissions: string[] },
  null
>("role:update", async (context, input) => {
  const parsed = updateRolePermissionsSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const role = await prisma.role.findUnique({
    where: { id: parsed.data.roleId },
    select: { id: true, slug: true, isSystem: true },
  })
  if (!role) return actionError("Role not found.", { code: "NOT_FOUND" })

  if (role.slug === "super-admin" && !context.isSuperAdmin) {
    return actionError(
      "Only a super administrator can edit the super administrator role.",
      {
        code: "FORBIDDEN",
      }
    )
  }

  const unknown = parsed.data.permissions.filter((key) => !isPermissionKey(key))
  if (unknown.length > 0) {
    return actionError(`Unknown permissions: ${unknown.join(", ")}`, {
      code: "VALIDATION",
    })
  }

  const permissions = await prisma.permission.findMany({
    where: { key: { in: parsed.data.permissions } },
    select: { id: true },
  })

  await withTx(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId: role.id } })
    if (permissions.length > 0) {
      await tx.rolePermission.createMany({
        data: permissions.map((permission) => ({
          roleId: role.id,
          permissionId: permission.id,
          grantedById: context.userId,
        })),
      })
    }
    // Force every holder of this role to pick up the change on their next request.
    const holders = await tx.userRole.findMany({
      where: { roleId: role.id },
      select: { userId: true },
    })
    if (holders.length > 0) {
      await tx.user.updateMany({
        where: { id: { in: holders.map((holder) => holder.userId) } },
        data: { tokenVersion: { increment: 1 } },
      })
    }
  })

  revalidatePath("/admin/roles")
  revalidatePath(`/admin/roles/${role.id}`)
  return actionOk(null, "Permissions updated.")
})

export const deleteRole = protectedAction<{ roleId: string }, null>(
  "role:delete",
  async (_context, input) => {
    // Roles are a global catalogue (no tenant column), so the guard here is
    // the input itself plus the system-role and in-use checks below.
    const roleId = typeof input?.roleId === "string" ? input.roleId.trim() : ""
    if (!roleId || roleId.length > 40) return actionError("Role not found.", { code: "NOT_FOUND" })
    const role = await prisma.role.findUnique({
      where: { id: roleId },
      select: {
        id: true,
        isSystem: true,
        name: true,
        _count: { select: { users: true } },
      },
    })
    if (!role) return actionError("Role not found.", { code: "NOT_FOUND" })
    if (role.isSystem) {
      return actionError(
        `${role.name} is a system role and cannot be deleted.`,
        {
          code: "FORBIDDEN",
        }
      )
    }
    if (role._count.users > 0) {
      return actionError(
        `${role._count.users} user(s) still hold this role. Reassign them first.`,
        { code: "CONFLICT" }
      )
    }

    await prisma.role.delete({ where: { id: role.id } })
    revalidatePath("/admin/roles")
    return actionOk(null, "Role deleted.")
  }
)

// ─── Departments ─────────────────────────────────────────────────────────────

export const createDepartment = protectedAction<
  {
    name: string
    code: string
    type: "CLINICAL" | "DIAGNOSTIC" | "SUPPORT" | "ADMINISTRATIVE"
    description?: string
    location?: string
    phone?: string
    costCenter?: string
    facilityId: string
  },
  { id: string }
>("department:manage", async (context, input) => {
  const parsed = departmentSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const data = parsed.data
  const facility = await prisma.facility.findFirst({
    where: { id: data.facilityId, organizationId: context.organizationId ?? "" },
    select: { id: true },
  })
  if (!facility) return actionError("Facility not found.", { code: "NOT_FOUND" })

  const clash = await prisma.department.findFirst({
    where: { facilityId: data.facilityId, code: data.code },
    select: { id: true },
  })
  if (clash) {
    return actionError(
      `Department code ${data.code} already exists in this facility.`,
      {
        code: "CONFLICT",
        fieldErrors: { code: ["Code already in use"] },
      }
    )
  }

  const department = await prisma.department.create({
    data: {
      facilityId: data.facilityId,
      name: data.name,
      code: data.code,
      type: data.type,
      description: data.description || null,
      location: data.location || null,
      phone: data.phone || null,
      costCenter: data.costCenter || null,
    },
    select: { id: true },
  })

  revalidatePath("/admin/departments")
  return actionOk(department, "Department created.")
})

export const updateDepartment = protectedAction<
  {
    id: string
    name: string
    code: string
    type: "CLINICAL" | "DIAGNOSTIC" | "SUPPORT" | "ADMINISTRATIVE"
    description?: string
    location?: string
    phone?: string
    costCenter?: string
    facilityId: string
  },
  { id: string }
>("department:manage", async (context, input) => {
  const parsed = departmentSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const department = await prisma.department.findFirst({
    where: { id: input.id, facility: { organizationId: context.organizationId ?? "" } },
    select: { id: true, facilityId: true },
  })
  if (!department) return actionError("Department not found.", { code: "NOT_FOUND" })

  const clash = await prisma.department.findFirst({
    where: { facilityId: department.facilityId, code: data.code, id: { not: department.id } },
    select: { id: true },
  })
  if (clash) {
    return actionError(`Department code ${data.code} already exists in this facility.`, {
      code: "CONFLICT",
      fieldErrors: { code: ["Code already in use"] },
    })
  }

  await prisma.department.update({
    where: { id: department.id },
    data: {
      name: data.name,
      code: data.code,
      type: data.type,
      description: data.description || null,
      location: data.location || null,
      phone: data.phone || null,
      costCenter: data.costCenter || null,
    },
  })

  revalidatePath("/admin/departments")
  return actionOk({ id: department.id }, "Department updated.")
})

export const toggleDepartmentActive = protectedAction<
  { id: string; isActive: boolean },
  null
>("department:manage", async (context, input) => {
  const department = await prisma.department.findFirst({
    where: { id: input.id, facility: { organizationId: context.organizationId ?? "" } },
    select: {
      id: true,
      name: true,
      _count: { select: { doctorProfiles: { where: { isActive: true } } } },
    },
  })
  if (!department) return actionError("Department not found.", { code: "NOT_FOUND" })

  if (!input.isActive && department._count.doctorProfiles > 0) {
    return actionError(
      `${department._count.doctorProfiles} active doctor(s) practise in ${department.name}. Move them to another department first.`,
      { code: "CONFLICT" }
    )
  }

  await prisma.department.update({
    where: { id: department.id },
    data: { isActive: input.isActive },
  })
  revalidatePath("/admin/departments")
  return actionOk(
    null,
    input.isActive ? "Department activated." : "Department deactivated."
  )
})

// ─── Organisation settings ───────────────────────────────────────────────────

export const updateOrganizationProfile = protectedAction<
  {
    name: string
    legalName?: string
    phone?: string
    email?: string
    website?: string
    addressLine1?: string
    city?: string
    state?: string
    postalCode?: string
    country: string
    taxId?: string
    currency: "INR" | "USD" | "EUR" | "GBP" | "AED" | "SGD"
    locale: "en-IN" | "en-US" | "en-GB" | "ar-AE" | "fr-FR"
    timezone: string
    patientIdLabel: string
    patientIdPrefix: string
    taxLabel: string
  },
  null
>("setting:update", async (context, input) => {
  const parsed = organizationProfileSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const data = parsed.data
  const currencySymbols: Record<string, string> = {
    INR: "₹",
    USD: "$",
    EUR: "€",
    GBP: "£",
    AED: "د.إ",
    SGD: "S$",
  }

  await prisma.organization.update({
    where: { id: context.organizationId ?? "" },
    data: {
      name: data.name,
      legalName: data.legalName || null,
      phone: data.phone || null,
      email: data.email || null,
      website: data.website || null,
      addressLine1: data.addressLine1 || null,
      city: data.city || null,
      state: data.state || null,
      postalCode: data.postalCode || null,
      country: data.country,
      taxId: data.taxId || null,
      currency: data.currency,
      currencySymbol: currencySymbols[data.currency] ?? data.currency,
      locale: data.locale,
      timezone: data.timezone,
      patientIdLabel: data.patientIdLabel,
      patientIdPrefix: data.patientIdPrefix,
      taxLabel: data.taxLabel,
    },
  })

  revalidatePath("/admin/settings")
  revalidatePath("/", "layout")
  return actionOk(null, "Organisation profile updated.")
})

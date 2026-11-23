"use server"

import { revalidatePath } from "next/cache"

import { hashPassword } from "@/lib/auth/password"
import { prisma } from "@/lib/prisma"
import { protectedAction } from "@/lib/rbac/guard"
import {
  createUserSchema,
  resetUserPasswordSchema,
  setUserRolesSchema,
  updateUserSchema,
  type CreateUserInput,
} from "@/lib/validation/user"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { withTx } from "@/lib/db/tx"

function blankToNull(value: string | undefined | null): string | null {
  if (!value) return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export const createUser = protectedAction<CreateUserInput, { id: string }>(
  ["user:create", "hr:manage"],
  async (context, input) => {
    const parsed = createUserSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)

    const data = parsed.data
    const email = data.email.toLowerCase().trim()

    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    })
    if (existing) {
      return actionError("A user with this email already exists.", {
        code: "CONFLICT",
        fieldErrors: { email: ["Email already in use"] },
      })
    }

    const roles = await prisma.role.findMany({
      where: { id: { in: data.roleIds } },
      select: { id: true },
    })

    if (roles.length !== data.roleIds.length) {
      return actionError("One or more selected roles no longer exist.", {
        code: "VALIDATION",
      })
    }

    // Guard: a non-super-admin must not grant a role that outranks their own.
    if (!context.isSuperAdmin) {
      const privileged = await prisma.role.findFirst({
        where: {
          id: { in: data.roleIds },
          slug: { in: ["super-admin", "hospital-admin"] },
        },
        select: { name: true },
      })
      if (privileged) {
        return actionError(
          `Only a super administrator can assign the ${privileged.name} role.`,
          {
            code: "FORBIDDEN",
          }
        )
      }
    }

    const user = await prisma.user.create({
      data: {
        name: data.name,
        email,
        phone: blankToNull(data.phone),
        employeeCode: blankToNull(data.employeeCode),
        designation: blankToNull(data.designation),
        speciality: blankToNull(data.speciality),
        departmentId: blankToNull(data.departmentId),
        facilityId: blankToNull(data.facilityId) ?? context.facilityId,
        organizationId: context.organizationId,
        passwordHash: await hashPassword(data.password),
        passwordChangedAt: new Date(),
        status: "ACTIVE",
        roles: {
          create: data.roleIds.map((roleId) => ({
            roleId,
            scope: "ALL" as const,
            assignedById: context.userId,
          })),
        },
      },
      select: { id: true },
    })

    revalidatePath("/admin/users")
    return actionOk(user, "User created.")
  }
)

export const updateUser = protectedAction<
  {
    id: string
    name: string
    phone?: string
    employeeCode?: string
    designation?: string
    speciality?: string
    departmentId?: string
    status: "INVITED" | "ACTIVE" | "SUSPENDED" | "INACTIVE"
  },
  { id: string }
>(["user:update", "hr:manage"], async (context, input) => {
  const parsed = updateUserSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const target = await prisma.user.findUnique({
    where: { id: parsed.data.id },
    select: { id: true, tokenVersion: true },
  })
  if (!target) return actionError("User not found.", { code: "NOT_FOUND" })

  // Nobody can lock themselves out of the system from this screen.
  if (target.id === context.userId && parsed.data.status !== "ACTIVE") {
    return actionError("You cannot suspend or deactivate your own account.", {
      code: "FORBIDDEN",
    })
  }

  await prisma.user.update({
    where: { id: parsed.data.id },
    data: {
      name: parsed.data.name,
      phone: blankToNull(parsed.data.phone),
      employeeCode: blankToNull(parsed.data.employeeCode),
      designation: blankToNull(parsed.data.designation),
      speciality: blankToNull(parsed.data.speciality),
      departmentId: blankToNull(parsed.data.departmentId),
      status: parsed.data.status,
      isActive: parsed.data.status === "ACTIVE",
      // Deactivating or suspending a user immediately invalidates their sessions.
      tokenVersion:
        parsed.data.status === "ACTIVE"
          ? target.tokenVersion
          : { increment: 1 },
    },
  })

  revalidatePath("/admin/users")
  revalidatePath(`/admin/users/${parsed.data.id}`)
  return actionOk({ id: parsed.data.id }, "User updated.")
})

export const setUserRoles = protectedAction<
  {
    userId: string
    assignments: {
      roleId: string
      scope: "ALL" | "DEPARTMENT" | "OWN"
      departmentId?: string | null
    }[]
  },
  null
>("role:assign", async (context, input) => {
  const parsed = setUserRolesSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const { userId, assignments } = parsed.data

  if (userId === context.userId) {
    return actionError(
      "You cannot change your own role assignments. Ask another administrator.",
      { code: "FORBIDDEN" }
    )
  }

  if (!context.isSuperAdmin) {
    const privileged = await prisma.role.findFirst({
      where: {
        id: { in: assignments.map((entry) => entry.roleId) },
        slug: { in: ["super-admin", "hospital-admin"] },
      },
      select: { name: true },
    })
    if (privileged) {
      return actionError(
        `Only a super administrator can grant the ${privileged.name} role.`,
        {
          code: "FORBIDDEN",
        }
      )
    }
  }

  await withTx(async (tx) => {
    await tx.userRole.deleteMany({ where: { userId } })
    await tx.userRole.createMany({
      data: assignments.map((entry) => ({
        userId,
        roleId: entry.roleId,
        scope: entry.scope,
        departmentId: entry.departmentId ?? null,
        assignedById: context.userId,
      })),
    })
    // Permission changes apply immediately to live sessions.
    await tx.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    })
  })

  revalidatePath("/admin/users")
  revalidatePath(`/admin/users/${userId}`)
  return actionOk(null, "Role assignments updated.")
})

export const resetUserPassword = protectedAction<
  { userId: string; newPassword: string; forceLogout: boolean },
  null
>("user:reset", async (_context, input) => {
  const parsed = resetUserPasswordSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const exists = await prisma.user.findUnique({
    where: { id: parsed.data.userId },
    select: { id: true },
  })
  if (!exists) return actionError("User not found.", { code: "NOT_FOUND" })

  await prisma.user.update({
    where: { id: parsed.data.userId },
    data: {
      passwordHash: await hashPassword(parsed.data.newPassword),
      passwordChangedAt: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null,
      ...(parsed.data.forceLogout ? { tokenVersion: { increment: 1 } } : {}),
    },
  })

  revalidatePath("/admin/users")
  return actionOk(null, "Password reset.")
})

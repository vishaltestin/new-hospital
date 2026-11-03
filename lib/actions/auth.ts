"use server"

import { AuthError } from "next-auth"
import { revalidatePath } from "next/cache"
import { headers } from "next/headers"

import { signIn, signOut } from "@/lib/auth/auth"
import { getSessionContext } from "@/lib/auth/session"
import { hashPassword, verifyPassword } from "@/lib/auth/password"
import { authenticatedAction } from "@/lib/rbac/guard"
import { changePasswordSchema } from "@/lib/validation/auth"
import { loginSchema, type LoginInput } from "@/lib/validation/auth"
import { prisma } from "@/lib/prisma"
import {
  actionError,
  actionOk,
  fromZodError,
  type ActionResult,
} from "@/lib/result"

/**
 * Credentials sign-in. Runs outside `protectedAction` deliberately — the caller
 * has no session yet — but performs its own validation and delegates the
 * credential check, lockout accounting and audit entry to Auth.js `authorize`.
 */
export async function loginAction(
  input: LoginInput
): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = loginSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const callbackUrl =
    parsed.data.callbackUrl && parsed.data.callbackUrl.startsWith("/")
      ? parsed.data.callbackUrl
      : "/dashboard"

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirect: false,
    })

    return actionOk({ redirectTo: callbackUrl })
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.type === "CredentialsSignin") {
        return actionError("Incorrect email or password.", {
          code: "VALIDATION",
        })
      }
      return actionError(error.message, { code: "INTERNAL" })
    }
    // `signIn` throws a redirect control-flow error on success in some paths.
    if (error instanceof Error && error.message === "NEXT_REDIRECT") {
      return actionOk({ redirectTo: callbackUrl })
    }
    console.error("[auth] login failed", error)
    return actionError("Unable to sign in right now. Please try again.", {
      code: "INTERNAL",
    })
  }
}

export async function logoutAction(): Promise<ActionResult<null>> {
  const context = await getSessionContext()

  if (context) {
    const requestHeaders = await headers()
    await prisma.auditLog.create({
      data: {
        actorId: context.userId,
        actorEmail: context.email,
        actorName: context.name,
        actorRoles: context.roles.map((role) => role.slug).join(","),
        organizationId: context.organizationId,
        action: "LOGOUT",
        entity: "Auth",
        summary: "Signed out",
        ipAddress: requestHeaders.get("x-forwarded-for")?.split(",")[0] ?? null,
        userAgent: requestHeaders.get("user-agent"),
        path: "/logout",
      },
    })
  }

  await signOut({ redirect: false })
  revalidatePath("/", "layout")
  return actionOk(null)
}

export const changeOwnPassword = authenticatedAction<
  { currentPassword: string; newPassword: string; confirmPassword: string },
  null
>(async (context, input) => {
  const parsed = changePasswordSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const user = await prisma.user.findUnique({
    where: { id: context.userId },
    select: { passwordHash: true },
  })

  if (!user?.passwordHash) {
    return actionError(
      "Your account has no password set. Contact an administrator."
    )
  }

  const valid = await verifyPassword(
    parsed.data.currentPassword,
    user.passwordHash
  )
  if (!valid) {
    return actionError("Your current password is incorrect.", {
      fieldErrors: { currentPassword: ["Incorrect password"] },
    })
  }

  await prisma.user.update({
    where: { id: context.userId },
    data: {
      passwordHash: await hashPassword(parsed.data.newPassword),
      passwordChangedAt: new Date(),
      tokenVersion: { increment: 1 },
    },
  })

  await prisma.auditLog.create({
    data: {
      actorId: context.userId,
      actorEmail: context.email,
      actorName: context.name,
      action: "PASSWORD_CHANGE",
      entity: "User",
      entityId: context.userId,
      summary: "Changed own password",
    },
  })

  return actionOk(null, "Password updated. Other devices have been signed out.")
})

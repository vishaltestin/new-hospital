"use server"

import QRCode from "qrcode"
import { revalidatePath } from "next/cache"

import { verifyPassword } from "@/lib/auth/password"
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  otpauthUri,
  verifyTotp,
} from "@/lib/auth/totp"
import { consumeSecondFactor } from "@/lib/auth/two-factor"
import { prisma } from "@/lib/prisma"
import { authenticatedAction, protectedAction } from "@/lib/rbac/guard"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { rateLimit } from "@/lib/security/rate-limit"
import { disableTwoFactorSchema, totpCodeSchema } from "@/lib/validation/auth"

const ISSUER = process.env.NEXT_PUBLIC_APP_NAME || "DigitalFueled HMS"

type AuditCtx = { userId: string; email: string | null; name: string | null }

async function audit(context: AuditCtx, entityId: string, summary: string) {
  await prisma.auditLog.create({
    data: {
      actorId: context.userId,
      actorEmail: context.email,
      actorName: context.name,
      action: "UPDATE",
      entity: "User",
      entityId,
      summary,
    },
  })
}

async function throttle(userId: string) {
  // Ten guesses per ten minutes per account across every 2FA endpoint here.
  const verdict = await rateLimit(`2fa:${userId}`, 10, 10 * 60_000)
  return verdict.allowed
    ? null
    : actionError(`Too many attempts. Try again in ${Math.ceil(verdict.retryAfterSeconds / 60)} minute(s).`, {
        code: "RATE_LIMITED",
      })
}

/** Step 1: create a secret (not yet active) and hand back a QR code for it. */
export const beginTwoFactorSetup = authenticatedAction<
  void,
  { qrSvg: string; secret: string; uri: string }
>(async (context) => {
  const user = await prisma.user.findUnique({
    where: { id: context.userId },
    select: { email: true, twoFactorEnabled: true },
  })
  if (!user) return actionError("Account not found.", { code: "NOT_FOUND" })
  if (user.twoFactorEnabled) {
    return actionError("Two-factor sign-in is already on.", { code: "CONFLICT" })
  }

  const secret = generateTotpSecret()
  // Stored encrypted and inert until confirmed: twoFactorEnabled stays false,
  // so sign-in ignores it if the user abandons the setup.
  await prisma.user.update({
    where: { id: context.userId },
    data: { twoFactorSecret: encryptSecret(secret), twoFactorLastStep: null },
  })

  const uri = otpauthUri(secret, user.email, ISSUER)
  const qrSvg = await QRCode.toString(uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" })
  return actionOk({ qrSvg, secret: secret.replace(/(.{4})/g, "$1 ").trim(), uri })
})

/** Step 2: prove the app works, switch 2FA on, issue recovery codes once. */
export const confirmTwoFactorSetup = authenticatedAction<
  { code: string },
  { recoveryCodes: string[] }
>(async (context, input) => {
  const parsed = totpCodeSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const limited = await throttle(context.userId)
  if (limited) return limited

  const user = await prisma.user.findUnique({
    where: { id: context.userId },
    select: { twoFactorEnabled: true, twoFactorSecret: true },
  })
  if (!user?.twoFactorSecret) {
    return actionError("Start the setup again — no pending secret was found.", { code: "CONFLICT" })
  }
  if (user.twoFactorEnabled) {
    return actionError("Two-factor sign-in is already on.", { code: "CONFLICT" })
  }

  const step = verifyTotp(decryptSecret(user.twoFactorSecret), parsed.data.code)
  if (step === null) {
    return actionError("That code didn't match.", {
      fieldErrors: { code: ["That code didn't match. Check the time on your phone and try the newest code."] },
    })
  }

  const recoveryCodes = generateRecoveryCodes()
  // Guard on twoFactorEnabled=false so a double submit can't issue two sets.
  const { count } = await prisma.user.updateMany({
    where: { id: context.userId, twoFactorEnabled: false },
    data: {
      twoFactorEnabled: true,
      twoFactorEnabledAt: new Date(),
      twoFactorLastStep: step,
      twoFactorRecoveryCodes: JSON.stringify(recoveryCodes.map(hashRecoveryCode)),
    },
  })
  if (count !== 1) return actionError("Two-factor sign-in is already on.", { code: "CONFLICT" })

  await audit(context, context.userId, "Turned on two-factor sign-in")
  revalidatePath("/profile")
  return actionOk({ recoveryCodes }, "Two-factor sign-in is on")
})

/** Replace every recovery code. Needs a current app code. */
export const regenerateRecoveryCodes = authenticatedAction<
  { code: string },
  { recoveryCodes: string[] }
>(async (context, input) => {
  const parsed = totpCodeSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const limited = await throttle(context.userId)
  if (limited) return limited

  const user = await prisma.user.findUnique({
    where: { id: context.userId },
    select: {
      id: true,
      twoFactorEnabled: true,
      twoFactorSecret: true,
      twoFactorLastStep: true,
      twoFactorRecoveryCodes: true,
    },
  })
  if (!user?.twoFactorEnabled) return actionError("Two-factor sign-in is off.", { code: "CONFLICT" })

  const verdict = await consumeSecondFactor({ ...user, twoFactorRecoveryCodes: null }, parsed.data.code)
  if (!verdict.ok) {
    return actionError("That code didn't match.", { fieldErrors: { code: ["That code didn't match"] } })
  }

  const recoveryCodes = generateRecoveryCodes()
  await prisma.user.update({
    where: { id: context.userId },
    data: { twoFactorRecoveryCodes: JSON.stringify(recoveryCodes.map(hashRecoveryCode)) },
  })
  await audit(context, context.userId, "Generated new two-factor recovery codes")
  revalidatePath("/profile")
  return actionOk({ recoveryCodes }, "New recovery codes created — the old ones no longer work")
})

/** Turn 2FA off. Needs the password *and* an app or recovery code. */
export const disableTwoFactor = authenticatedAction<{ password: string; code: string }, null>(
  async (context, input) => {
    const parsed = disableTwoFactorSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const limited = await throttle(context.userId)
    if (limited) return limited

    const user = await prisma.user.findUnique({
      where: { id: context.userId },
      select: {
        id: true,
        passwordHash: true,
        twoFactorEnabled: true,
        twoFactorSecret: true,
        twoFactorLastStep: true,
        twoFactorRecoveryCodes: true,
      },
    })
    if (!user?.twoFactorEnabled) return actionError("Two-factor sign-in is already off.", { code: "CONFLICT" })
    if (!user.passwordHash || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return actionError("Your password is incorrect.", { fieldErrors: { password: ["Incorrect password"] } })
    }
    const verdict = await consumeSecondFactor(user, parsed.data.code)
    if (!verdict.ok) {
      return actionError("That code didn't match.", { fieldErrors: { code: ["That code didn't match"] } })
    }

    await prisma.user.update({
      where: { id: context.userId },
      data: {
        twoFactorEnabled: false,
        twoFactorEnabledAt: null,
        twoFactorSecret: null,
        twoFactorLastStep: null,
        twoFactorRecoveryCodes: null,
      },
    })
    await audit(context, context.userId, "Turned off two-factor sign-in")
    revalidatePath("/profile")
    return actionOk(null, "Two-factor sign-in is off")
  }
)

/**
 * Helpdesk: a user lost their phone *and* their recovery codes. Clears 2FA and
 * signs them out everywhere; they sign in with their password and can enrol
 * again from their profile.
 */
export const adminResetTwoFactor = protectedAction<{ userId: string }, null>(
  "user:reset",
  async (context, input) => {
    const userId = typeof input?.userId === "string" ? input.userId : ""
    if (userId === context.userId) {
      return actionError("Use your own profile to manage your two-factor sign-in.", { code: "FORBIDDEN" })
    }
    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null, organizationId: context.organizationId ?? "" },
      select: { id: true, email: true, twoFactorEnabled: true },
    })
    if (!user) return actionError("User not found.", { code: "NOT_FOUND" })
    if (!user.twoFactorEnabled) {
      return actionError("This user does not have two-factor sign-in on.", { code: "CONFLICT" })
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: false,
        twoFactorEnabledAt: null,
        twoFactorSecret: null,
        twoFactorLastStep: null,
        twoFactorRecoveryCodes: null,
        tokenVersion: { increment: 1 },
      },
    })
    await audit(context, user.id, `Reset two-factor sign-in for ${user.email}`)
    revalidatePath("/admin/users")
    return actionOk(null, `Two-factor sign-in reset for ${user.email}`)
  }
)

"use server"

import { createHash, randomBytes } from "node:crypto"
import { headers } from "next/headers"

import { hashPassword } from "@/lib/auth/password"
import { requestMeta } from "@/lib/audit/context"
import { sendMail } from "@/lib/mail/mailer"
import { prisma } from "@/lib/prisma"
import { protectedAction } from "@/lib/rbac/guard"
import { actionError, actionOk, fromZodError, type ActionResult } from "@/lib/result"
import { rateLimit } from "@/lib/security/rate-limit"
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/validation/auth"

const TOKEN_TTL_MINUTES = 30
const GENERIC_REPLY =
  "If that address belongs to an active account, a reset link is on its way. It expires in 30 minutes."

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

async function appOrigin(): Promise<string> {
  const configured = process.env.AUTH_URL?.trim()
  if (configured) return new URL(configured).origin
  const h = await headers()
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")
  return `${proto.split(",")[0]}://${host.split(",")[0]}`
}

/**
 * Issues a single-use reset token (stored hashed) and returns the raw link.
 * Earlier unused tokens for the user are retired, so only the newest works.
 */
async function issueToken(userId: string, createdBy: string | null): Promise<string> {
  const raw = randomBytes(32).toString("base64url")
  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash: hashToken(raw),
        expiresAt: new Date(Date.now() + TOKEN_TTL_MINUTES * 60_000),
        createdBy,
      },
    }),
  ])
  return `${await appOrigin()}/reset-password?token=${raw}`
}

function resetEmail(name: string, link: string, byAdmin: boolean) {
  return {
    subject: "Reset your DigitalFueled HMS password",
    text: [
      `Hello ${name},`,
      "",
      byAdmin
        ? "Your administrator has issued a password reset for your DigitalFueled HMS account."
        : "We received a request to reset the password for your DigitalFueled HMS account.",
      `Open this link within ${TOKEN_TTL_MINUTES} minutes to choose a new password:`,
      link,
      "",
      "If you did not ask for this, ignore this email — your password stays as it is.",
      "— DigitalFueled Multispeciality Hospital IT",
    ].join("\n"),
  }
}

/**
 * Self-service "forgot password". Always answers the same way, whether or not
 * the address exists, so the form cannot be used to discover accounts.
 */
export async function requestPasswordReset(input: { email: string }): Promise<ActionResult<null>> {
  const parsed = forgotPasswordSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const email = parsed.data.email.trim().toLowerCase()

  const meta = requestMeta(await headers())
  const byAddress = await rateLimit(`pwreset:ip:${meta.ipAddress ?? "unknown"}`, 10, 15 * 60_000)
  const byEmail = await rateLimit(`pwreset:email:${email}`, 3, 60 * 60_000)
  if (!byAddress.allowed) {
    return actionError("Too many reset requests from this network. Try again a little later.", {
      code: "RATE_LIMITED",
    })
  }
  // A throttled address gets the generic reply too: no extra mail, no signal.
  if (!byEmail.allowed) return actionOk(null, GENERIC_REPLY)

  const user = await prisma.user.findFirst({
    where: { email, status: "ACTIVE", deletedAt: null },
    select: { id: true, name: true, email: true },
  })
  if (user) {
    const link = await issueToken(user.id, null)
    const mail = resetEmail(user.name, link, false)
    await sendMail({ to: user.email, ...mail })
    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        action: "PASSWORD_CHANGE",
        entity: "User",
        entityId: user.id,
        summary: "Requested a password reset link",
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    })
  }
  return actionOk(null, GENERIC_REPLY)
}

/** Checks a link before showing the form (does not consume it). */
export async function inspectResetToken(token: string): Promise<"valid" | "expired" | "invalid"> {
  if (!token || token.length > 200) return "invalid"
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { usedAt: true, expiresAt: true },
  })
  if (!row || row.usedAt) return "invalid"
  if (row.expiresAt.getTime() < Date.now()) return "expired"
  return "valid"
}

/** Sets a new password from a reset link. The token is consumed atomically. */
export async function resetPasswordWithToken(input: {
  token: string
  newPassword: string
  confirmPassword: string
}): Promise<ActionResult<null>> {
  const parsed = resetPasswordSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)

  const meta = requestMeta(await headers())
  const throttle = await rateLimit(`pwreset:use:${meta.ipAddress ?? "unknown"}`, 20, 15 * 60_000)
  if (!throttle.allowed) {
    return actionError("Too many attempts. Try again a little later.", { code: "RATE_LIMITED" })
  }

  const tokenHash = hashToken(parsed.data.token)
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true, usedAt: true, expiresAt: true },
  })
  if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) {
    return actionError("This reset link has expired or was already used. Request a new one.", {
      code: "VALIDATION",
    })
  }

  // Claim the token first: of two simultaneous submits, exactly one wins.
  const claimed = await prisma.passwordResetToken.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  })
  if (claimed.count !== 1) {
    return actionError("This reset link was already used. Request a new one.", { code: "CONFLICT" })
  }

  const user = await prisma.user.update({
    where: { id: row.userId },
    data: {
      passwordHash: await hashPassword(parsed.data.newPassword),
      passwordChangedAt: new Date(),
      // Signs out every existing session and clears any lockout.
      tokenVersion: { increment: 1 },
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
    select: { id: true, email: true, name: true },
  })
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      actorEmail: user.email,
      actorName: user.name,
      action: "PASSWORD_CHANGE",
      entity: "User",
      entityId: user.id,
      summary: "Password reset with an emailed link",
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  })
  return actionOk(null, "Password updated. Sign in with your new password.")
}

/**
 * Helpdesk flow: an administrator issues a link for a user (e.g. locked out,
 * no access to email). The link is emailed and also returned once so it can be
 * handed over in person; only its hash is stored.
 */
export const issuePasswordResetLink = protectedAction<
  { userId: string },
  { link: string; emailed: boolean; expiresInMinutes: number }
>("user:reset", async (context, input) => {
  const userId = typeof input?.userId === "string" ? input.userId : ""
  const user = await prisma.user.findFirst({
    where: { id: userId, status: "ACTIVE", deletedAt: null, organizationId: context.organizationId ?? "" },
    select: { id: true, name: true, email: true },
  })
  if (!user) return actionError("Only an active account can be sent a reset link.", { code: "NOT_FOUND" })

  const link = await issueToken(user.id, context.userId)
  const { delivered } = await sendMail({ to: user.email, ...resetEmail(user.name, link, true) })
  await prisma.auditLog.create({
    data: {
      actorId: context.userId,
      actorEmail: context.email,
      actorName: context.name,
      action: "PASSWORD_CHANGE",
      entity: "User",
      entityId: user.id,
      summary: `Issued a password reset link for ${user.email}`,
    },
  })
  return actionOk(
    { link, emailed: delivered, expiresInMinutes: TOKEN_TTL_MINUTES },
    delivered ? `Reset link emailed to ${user.email}` : "Reset link created"
  )
})

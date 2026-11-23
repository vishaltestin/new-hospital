import NextAuth, { type DefaultSession } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { headers } from "next/headers"

import { authConfig } from "@/lib/auth/auth.config"
import { fakeVerify, verifyPassword } from "@/lib/auth/password"
import { runWithActor, requestMeta } from "@/lib/audit/context"
import { prisma, prismaBase } from "@/lib/prisma"
import { loginSchema } from "@/lib/validation/auth"
import { AppError, RateLimitError } from "@/lib/errors"
import { consumeSecondFactor } from "@/lib/auth/two-factor"
import { rateLimit } from "@/lib/security/rate-limit"

declare module "next-auth" {
  interface Session {
    user: {
      id: string
      tokenVersion: number
    } & DefaultSession["user"]
  }
}

const MAX_FAILED_ATTEMPTS = 5
const LOCKOUT_MINUTES = 15

async function recordLoginEvent(input: {
  action: "LOGIN" | "LOGIN_FAILED"
  email: string
  userId?: string | null
  name?: string | null
  detail: string
  ipAddress: string | null
  userAgent: string | null
}) {
  try {
    await prismaBase.auditLog.create({
      data: {
        actorId: input.userId ?? null,
        actorEmail: input.email,
        actorName: input.name ?? null,
        action: input.action,
        entity: "Auth",
        summary: input.detail,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        path: "/login",
      },
    })
  } catch (error) {
    console.error("[auth] could not record login event", error)
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  logger: {
    // A locked or throttled sign-in is policy, not a fault: one warning line
    // instead of a stack trace per attempt.
    error(error) {
      const inner = (error.cause as { err?: unknown } | undefined)?.err
      if (
        inner instanceof RateLimitError ||
        (inner instanceof AppError && inner.expose) ||
        (error as { type?: string }).type === "CredentialsSignin"
      ) {
        console.warn(`[auth] ${inner instanceof Error ? inner.message : "rejected credentials"}`)
        return
      }
      console.error("[auth]", error)
    },
  },
  ...authConfig,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        otp: { label: "Authentication code", type: "text" },
      },
      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials)
        if (!parsed.success) return null

        const { email, password, otp } = parsed.data
        const normalizedEmail = email.toLowerCase().trim()

        const requestHeaders = await headers()
        const meta = requestMeta(requestHeaders)

        // Credential stuffing guard: one address may try 20 sign-ins per 10 min,
        // whichever accounts it targets. Per-account lockout still applies.
        const throttle = await rateLimit(`login:${meta.ipAddress ?? "unknown"}`, 20, 10 * 60_000)
        if (!throttle.allowed) {
          throw new RateLimitError(
            `Too many sign-in attempts from this network. Try again in ${Math.ceil(throttle.retryAfterSeconds / 60)} minute(s).`
          )
        }

        const user = await prisma.user.findUnique({
          where: { email: normalizedEmail },
          include: { roles: { include: { role: true } } },
        })

        if (!user || !user.passwordHash) {
          await fakeVerify(password)
          await recordLoginEvent({
            action: "LOGIN_FAILED",
            email: normalizedEmail,
            detail: "Failed sign-in — no such account",
            ...meta,
          })
          return null
        }

        if (user.lockedUntil && user.lockedUntil > new Date()) {
          throw new RateLimitError(
            "This account is temporarily locked after repeated failed attempts. Try again later."
          )
        }

        if (!user.isActive || user.status !== "ACTIVE" || user.deletedAt) {
          await recordLoginEvent({
            action: "LOGIN_FAILED",
            email: normalizedEmail,
            userId: user.id,
            name: user.name,
            detail: "Failed sign-in — account is not active",
            ...meta,
          })
          return null
        }

        const passwordValid = await verifyPassword(password, user.passwordHash)

        if (!passwordValid) {
          // Atomic increment: parallel guesses cannot all read the same stale
          // count and slip past the lockout threshold.
          // Single autocommit statements. Prisma's update-with-select runs
          // SELECT/UPDATE/SELECT in an implicit transaction, which fails with
          // MariaDB 1020 when several guesses land at once. The attempt itself
          // is audited as a LOGIN_FAILED event below.
          const lockUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60_000)
          await prismaBase.$executeRaw`UPDATE User SET failedLoginAttempts = failedLoginAttempts + 1 WHERE id = ${user.id}`
          await prismaBase.$executeRaw`UPDATE User SET lockedUntil = ${lockUntil} WHERE id = ${user.id} AND failedLoginAttempts >= ${MAX_FAILED_ATTEMPTS} AND (lockedUntil IS NULL OR lockedUntil < ${new Date()})`
          const attempts = user.failedLoginAttempts + 1

          await recordLoginEvent({
            action: "LOGIN_FAILED",
            email: normalizedEmail,
            userId: user.id,
            name: user.name,
            detail: `Failed sign-in — incorrect password (attempt ${attempts}/${MAX_FAILED_ATTEMPTS})`,
            ...meta,
          })

          return null
        }

        // Second factor. The password was right, so say so only by asking for
        // the code; a wrong code counts towards the same lockout as a wrong
        // password, and the sign-in rate limit above still applies.
        let secondFactor = ""
        if (user.twoFactorEnabled && user.twoFactorSecret) {
          if (!otp) {
            throw new AppError("Enter the 6-digit code from your authenticator app.", {
              code: "TWO_FACTOR_REQUIRED",
              status: 401,
              expose: true,
            })
          }
          const verdict = await consumeSecondFactor(user, otp)
          if (!verdict.ok) {
            const lockUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60_000)
            await prismaBase.$executeRaw`UPDATE User SET failedLoginAttempts = failedLoginAttempts + 1 WHERE id = ${user.id}`
            await prismaBase.$executeRaw`UPDATE User SET lockedUntil = ${lockUntil} WHERE id = ${user.id} AND failedLoginAttempts >= ${MAX_FAILED_ATTEMPTS} AND (lockedUntil IS NULL OR lockedUntil < ${new Date()})`
            await recordLoginEvent({
              action: "LOGIN_FAILED",
              email: normalizedEmail,
              userId: user.id,
              name: user.name,
              detail: `Failed sign-in — incorrect two-factor code (attempt ${user.failedLoginAttempts + 1}/${MAX_FAILED_ATTEMPTS})`,
              ...meta,
            })
            throw new AppError("That code didn't work. Check the time on your phone and try the newest code.", {
              code: "VALIDATION",
              status: 401,
              expose: true,
            })
          }
          secondFactor =
            verdict.method === "recovery"
              ? ` · two-factor: recovery code (${verdict.recoveryLeft} left)`
              : " · two-factor: app"
        }

        // Success — clear counters and stamp the login (audited as LOGIN).
        await prismaBase.$executeRaw`UPDATE User SET failedLoginAttempts = 0, lockedUntil = NULL, lastLoginAt = ${new Date()} WHERE id = ${user.id}`

        await recordLoginEvent({
          action: "LOGIN",
          email: normalizedEmail,
          userId: user.id,
          name: user.name,
          detail: `Signed in as ${user.roles.map((entry) => entry.role.name).join(", ") || "no role"}${secondFactor}`,
          ...meta,
        })

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
          tokenVersion: user.tokenVersion,
        }
      },
    }),
  ],
  events: {
    async signOut() {
      // Session revocation on sign-out is handled by rotating the JWT cookie;
      // explicit audit entries are written by the calling action.
    },
  },
})

/**
 * Runs a server-side operation with the signed-in user as the audit actor so
 * that Prisma writes are attributed automatically.
 */
export async function withAuthActor<T>(
  fn: (context: {
    userId: string
    email: string | null
    name: string | null
    roles: string
  }) => Promise<T>
): Promise<T> {
  const session = await auth()
  if (!session?.user?.id) {
    return runWithActor({}, () =>
      fn({ userId: "", email: null, name: null, roles: "" })
    )
  }

  const requestHeaders = await headers()
  const meta = requestMeta(requestHeaders)

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: {
      roles: { include: { role: true } },
      department: { select: { id: true } },
      facility: { select: { id: true } },
      organization: { select: { id: true } },
    },
  })

  const roles = user?.roles.map((entry) => entry.role.slug).join(",") ?? ""

  return runWithActor(
    {
      actorId: session.user.id,
      actorEmail: user?.email ?? session.user.email ?? null,
      actorName: user?.name ?? session.user.name ?? null,
      actorRoles: roles,
      organizationId: user?.organization?.id ?? user?.organizationId ?? null,
      facilityId: user?.facility?.id ?? user?.facilityId ?? null,
      departmentId: user?.department?.id ?? null,
      ...meta,
    },
    () =>
      fn({
        userId: session.user.id,
        email: user?.email ?? null,
        name: user?.name ?? null,
        roles,
      })
  )
}

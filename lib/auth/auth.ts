import NextAuth, { type DefaultSession } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { headers } from "next/headers"

import { authConfig } from "@/lib/auth/auth.config"
import { fakeVerify, verifyPassword } from "@/lib/auth/password"
import { runWithActor, requestMeta } from "@/lib/audit/context"
import { prisma, prismaBase } from "@/lib/prisma"
import { loginSchema } from "@/lib/validation/auth"
import { RateLimitError } from "@/lib/errors"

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
  ...authConfig,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials)
        if (!parsed.success) return null

        const { email, password } = parsed.data
        const normalizedEmail = email.toLowerCase().trim()

        const requestHeaders = await headers()
        const meta = requestMeta(requestHeaders)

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
          const attempts = user.failedLoginAttempts + 1
          await prisma.user.update({
            where: { id: user.id },
            data: {
              failedLoginAttempts: attempts,
              lockedUntil:
                attempts >= MAX_FAILED_ATTEMPTS
                  ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000)
                  : null,
            },
          })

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

        // Success — clear counters and stamp the login.
        await prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: new Date(),
          },
        })

        await recordLoginEvent({
          action: "LOGIN",
          email: normalizedEmail,
          userId: user.id,
          name: user.name,
          detail: `Signed in as ${user.roles.map((entry) => entry.role.name).join(", ") || "no role"}`,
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

import type { NextAuthConfig } from "next-auth"

/**
 * Configuration that is safe to evaluate at the edge / in the proxy: no Prisma,
 * no bcrypt. The Credentials provider (which needs the database) is added in
 * `lib/auth/auth.ts`.
 */
export const authConfig = {
  pages: {
    signIn: "/login",
    error: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60, // one shift
    updateAge: 15 * 60,
  },
  trustHost: true,
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.sub = user.id
        // Denormalised for the proxy so it can reject stale tokens cheaply.
        token.email = user.email
        token.name = user.name
        token.tokenVersion =
          (user as { tokenVersion?: number }).tokenVersion ?? 0
      }
      return token
    },
    session({ session, token }) {
      if (token.sub && session.user) {
        session.user.id = token.sub
        session.user.tokenVersion =
          (token.tokenVersion as number | undefined) ?? 0
      }
      return session
    },
  },
} satisfies Omit<NextAuthConfig, "providers">

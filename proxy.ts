import { NextResponse, type NextRequest } from "next/server"

/**
 * Next.js 16 renamed `middleware` to `proxy`. This runs before every matched
 * request on the Node.js runtime.
 *
 * Authorisation itself is NOT decided here — it cannot be, safely, without a
 * database round-trip on every asset request. Instead the proxy performs the
 * "optimistic" check: if there is no session cookie at all, private routes
 * short-circuit to /login. The authoritative checks (session validity, account
 * status, token version, roles, permissions) run in the server layout and in
 * every server action via `requireSession` / `protectedAction`.
 */

const SESSION_COOKIE_NAMES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
]

/** Routes reachable without a session. */
const PUBLIC_PREFIXES = [
  "/login",
  "/forgot-password",
  "/reset-password",
  // Public website
  "/specialities",
  "/our-doctors",
  "/book",
  "/about",
  "/contact",
  "/site",
]

/** Exact public paths (the landing page). */
const PUBLIC_EXACT = ["/"]

/** Routes that must never be gated (auth endpoints, health, static). */
const ALWAYS_ALLOWED = ["/api/auth", "/api/health", "/_next", "/favicon.ico"]

function hasSessionCookie(request: NextRequest): boolean {
  return SESSION_COOKIE_NAMES.some((name) =>
    Boolean(request.cookies.get(name)?.value)
  )
}

/**
 * Baseline security headers applied to every response.
 *
 * Frame embedding is denied by default (`X-Frame-Options: DENY` + CSP
 * frame-ancestors 'none'). Set `ALLOW_IFRAME_EMBEDDING=true` only for demo or
 * preview deployments that intentionally render the app inside an iframe.
 */
const ALLOW_EMBEDDING = process.env.ALLOW_IFRAME_EMBEDDING === "true"

function withSecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Content-Type-Options", "nosniff")
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin")
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()"
  )

  if (!ALLOW_EMBEDDING) {
    response.headers.set("X-Frame-Options", "DENY")
    response.headers.set(
      "Content-Security-Policy",
      "frame-ancestors 'none'; object-src 'none'; base-uri 'self'"
    )
  } else {
    // Still block clickjacking from arbitrary origins? No — embedding is the
    // explicit intent here, so only the framing directives are relaxed.
    response.headers.set(
      "Content-Security-Policy",
      "object-src 'none'; base-uri 'self'"
    )
  }

  return response
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  if (ALWAYS_ALLOWED.some((prefix) => pathname.startsWith(prefix))) {
    return withSecurityHeaders(NextResponse.next())
  }

  const isPublic =
    PUBLIC_EXACT.includes(pathname) ||
    PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix.replace(/\/$/, "")}/`))
  const authenticated = hasSessionCookie(request)

  // Signed-in users should not sit on the login screen — unless the app sent
  // them there because their session is no longer valid (revoked by an admin,
  // a password change, suspension, idle sign-out). The cookie is still present
  // but dead; clear it here, otherwise /login → /dashboard → /login loops.
  if (authenticated && pathname.startsWith("/login")) {
    if (request.nextUrl.searchParams.has("reason")) {
      const response = NextResponse.next()
      for (const cookie of request.cookies.getAll()) {
        if (SESSION_COOKIE_NAMES.some((name) => cookie.name === name || cookie.name.startsWith(`${name}.`))) {
          response.cookies.delete(cookie.name)
        }
      }
      return withSecurityHeaders(response)
    }
    return withSecurityHeaders(
      NextResponse.redirect(new URL("/dashboard", request.url))
    )
  }

  if (!authenticated && !isPublic) {
    const loginUrl = new URL("/login", request.url)
    if (pathname !== "/") {
      loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`)
    }
    return withSecurityHeaders(NextResponse.redirect(loginUrl))
  }

  return withSecurityHeaders(NextResponse.next())
}

export const config = {
  matcher: [
    /*
     * Match everything except Next internals and static asset extensions.
     */
    "/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff|woff2|ttf)$).*)",
  ],
}

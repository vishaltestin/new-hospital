import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // Don't advertise the framework version.
  poweredByHeader: false,
  // Allows the hosted preview / tunnelled dev origins to reach the dev server.
  allowedDevOrigins: ["*.e2b.app", "*.e2b.dev", "*.vercel.app"],
  // Type safety and lint are their own gates (`npm run typecheck`, `npm run lint`,
  // both run by `npm run verify` before any build). The build host for this
  // project has ~2 GB of RAM: Turbopack and the in-build type-checker cannot
  // hold the program at the same time, so the build does not repeat them.
  typescript: { ignoreBuildErrors: true },
  // The floating dev badge overlaps the sidebar footer during demos.
  devIndicators: false,
}

export default nextConfig

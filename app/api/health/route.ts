import { NextResponse } from "next/server"

import { prismaBase } from "@/lib/prisma-base"

export const dynamic = "force-dynamic"

/** Liveness + database readiness probe for load balancers and uptime checks. */
export async function GET() {
  const started = Date.now()
  try {
    await prismaBase.$queryRaw`SELECT 1`
    return NextResponse.json(
      { status: "ok", database: "up", latencyMs: Date.now() - started },
      { headers: { "cache-control": "no-store" } }
    )
  } catch {
    return NextResponse.json(
      { status: "degraded", database: "down" },
      { status: 503, headers: { "cache-control": "no-store" } }
    )
  }
}

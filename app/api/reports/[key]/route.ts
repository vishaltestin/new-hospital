import { NextResponse } from "next/server"

import { getSessionContext } from "@/lib/auth/session"
import { csvFileName, resolveRange } from "@/lib/analytics/rules"
import { csvForReport, findReport } from "@/lib/reports/catalog"
import { prismaBase } from "@/lib/prisma-base"
import { requestMeta } from "@/lib/audit/context"

export const dynamic = "force-dynamic"

/**
 * CSV export for one report. Deliberately a route handler rather than a server
 * action: the browser's own download machinery handles the file, which keeps
 * multi-thousand-row exports off the React round trip.
 *
 * Permission is checked twice over — the report's own permission and
 * `report:export`, because downloading patient data has a different risk
 * profile from looking at it on screen. Every export is audited.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string }> }
) {
  const { key } = await params
  const context = await getSessionContext()

  if (!context) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 })
  }

  const definition = findReport(key)
  if (!definition) {
    return NextResponse.json({ error: "Unknown report" }, { status: 404 })
  }

  if (!context.can(definition.permission) || !context.can("report:export")) {
    return NextResponse.json({ error: "Not permitted to export this report" }, { status: 403 })
  }

  const url = new URL(request.url)
  const range = resolveRange(
    url.searchParams.get("from") ?? undefined,
    url.searchParams.get("to") ?? undefined
  )

  const rows = await definition.run(context, range)
  const csv = csvForReport(definition, rows)

  const meta = requestMeta(request.headers)
  await prismaBase.auditLog.create({
    data: {
      actorId: context.userId,
      actorEmail: context.email,
      actorName: context.name,
      actorRoles: context.roles.map((role) => role.slug).join(","),
      organizationId: context.organizationId,
      facilityId: context.facilityId,
      action: "EXPORT",
      entity: "Report",
      entityId: definition.key,
      summary: `Exported "${definition.title}" — ${rows.length} row(s), ${range.fromISO} to ${range.toISO}`,
      path: url.pathname + url.search,
      ...meta,
    },
  })

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${csvFileName(definition.key, range.fromISO, range.toISO)}"`,
      "cache-control": "no-store",
    },
  })
}

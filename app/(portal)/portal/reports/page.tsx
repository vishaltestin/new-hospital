import type { Metadata } from "next"
import Link from "next/link"
import { Printer } from "lucide-react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { NoPortalRecord, FlagHint } from "@/components/portal/portal-parts"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getPortalImagingReports,
  getPortalLabReports,
  getPortalPatient,
} from "@/lib/queries/portal"
import { formatDate, formatDateTime } from "@/lib/format"
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "My results" }
export const dynamic = "force-dynamic"

export default async function PortalReportsPage() {
  const context = await requirePermission("portal:access", {
    nextPath: "/portal/reports",
  })
  const patient = await getPortalPatient(context)
  if (!patient) return <NoPortalRecord />

  const [lab, imaging] = await Promise.all([
    getPortalLabReports(patient.id),
    getPortalImagingReports(patient.id),
  ])

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Results</h1>
        <p className="text-sm text-muted-foreground">
          Only results a clinician has signed off appear here. A flagged value
          is not a diagnosis — take it to your doctor.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Laboratory</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {lab.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No verified lab results yet.
            </p>
          ) : (
            lab.map((report) => (
              <div key={report.orderId} className="rounded-md border">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b bg-muted/40 px-3 py-2">
                  <div>
                    <p className="text-sm font-medium">{report.orderSummary}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {report.orderNo}
                      {report.orderedBy
                        ? ` · ordered by ${report.orderedBy}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="text-[11px] text-muted-foreground">
                      {formatDateTime(report.reportedOn)}
                    </p>
                    <Link
                      href={`/print/lab/${report.orderId}`}
                      target="_blank"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <Printer className="size-3.5" /> Print / PDF
                    </Link>
                  </div>
                </div>
                <DataGrid
                  bare
                  dense
                  searchable={false}
                  columns={[
                    { id: "test", header: "Test", wrap: true },
                    { id: "result", header: "Result", align: "right" },
                    {
                      id: "reference",
                      header: "Reference",
                      align: "right",
                      hideBelow: "sm",
                      wrap: true,
                    },
                    { id: "flag", header: "", align: "right", sortable: false },
                  ]}
                  rows={report.items.map((item) => ({
                    id: item.id,
                    cells: {
                      test: item.testName,
                      result: (
                        <>
                          {item.value}
                          {item.unit ? ` ${item.unit}` : ""}
                        </>
                      ),
                      reference: (
                        <span className="text-xs text-muted-foreground">
                          {item.reference ?? ""}
                        </span>
                      ),
                      flag: <FlagHint flag={item.flag} />,
                    },
                  }))}
                />
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Imaging</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {imaging.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No filed imaging reports yet.
            </p>
          ) : (
            imaging.map((study) => (
              <div key={study.orderNo} className="rounded-md border px-3 py-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium">
                    {study.examName}{" "}
                    <span className="text-[11px] font-normal text-muted-foreground">
                      {study.modality.replace(/_/g, " ")}
                    </span>
                  </p>
                  <div className="flex items-center gap-3">
                    <p className="text-[11px] text-muted-foreground">
                      {formatDate(study.reportedAt)}
                    </p>
                    <Link
                      href={`/print/radiology/${study.studyId}`}
                      target="_blank"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <Printer className="size-3.5" /> Print / PDF
                    </Link>
                  </div>
                </div>
                {study.impression ? (
                  <p className="mt-1 text-xs whitespace-pre-line">
                    <span className="font-medium">Impression: </span>
                    {study.impression}
                  </p>
                ) : null}
                {study.recommendation ? (
                  <p className="mt-1 text-xs whitespace-pre-line text-muted-foreground">
                    <span className="font-medium">Advice: </span>
                    {study.recommendation}
                  </p>
                ) : null}
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {study.orderNo}
                  {study.radiologist
                    ? ` · reported by ${study.radiologist}`
                    : ""}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  )
}

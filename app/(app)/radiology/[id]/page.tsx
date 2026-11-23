import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Printer, ScanLine, Stethoscope } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { CriticalAlertList } from "@/components/diagnostics/alert-list"
import { StudyActions } from "@/components/diagnostics/study-actions"
import { CriticalBadge, ImagingStatusBadge } from "@/components/diagnostics/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { getStudy, listCriticalAlerts } from "@/lib/queries/diagnostics"
import { logPhiView } from "@/lib/audit/phi"
import { formatDateTime } from "@/lib/format"
import { MODALITY_LABELS } from "@/lib/validation/diagnostics"

export const metadata: Metadata = { title: "Imaging study" }
export const dynamic = "force-dynamic"

export default async function StudyPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePermission("radiology:read", { nextPath: "/radiology" })
  const { id } = await params

  const study = await getStudy(context, id)
  if (!study) notFound()

  await logPhiView(context, {
    patientId: study.order.patient.id,
    entityLabel: `imaging study ${study.examName}`,
    path: `/radiology/${study.id}`,
  })

  const alerts = study.alerts.length
    ? (await listCriticalAlerts(context, { status: "open" })).filter((alert) =>
        study.alerts.some((open) => open.id === alert.id)
      )
    : []

  const patientName = `${study.order.patient.firstName} ${study.order.patient.lastName}`.trim()
  const hasReport = Boolean(study.impression || study.findings)

  return (
    <div className="space-y-4">
      <PageHeader
        title={study.examName}
        description={`${MODALITY_LABELS[study.modality as keyof typeof MODALITY_LABELS] ?? study.modality}${
          study.bodyPart ? ` · ${study.bodyPart}` : ""
        }`}
        icon={ScanLine}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Radiology", href: "/radiology" },
          { label: study.order.orderNo },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/radiology">
                <ArrowLeft /> Worklist
              </Link>
            </Button>
            {hasReport ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/print/radiology/${study.id}`} target="_blank">
                  <Printer /> Print report
                </Link>
              </Button>
            ) : null}
            <StudyActions
              studyId={study.id}
              status={study.status}
              canPerform={context.can("radiology:perform")}
              canReport={context.can("radiology:report")}
              existing={{
                findings: study.findings,
                impression: study.impression,
                recommendation: study.recommendation,
                isCritical: study.isCritical,
              }}
            />
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Report</CardTitle>
              <div className="flex items-center gap-1.5">
                <ImagingStatusBadge status={study.status} />
                {study.isCritical ? <CriticalBadge /> : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {hasReport ? (
                <>
                  {study.findings ? (
                    <div>
                      <p className="text-muted-foreground mb-1 text-xs font-medium">
                        Findings
                      </p>
                      <p className="whitespace-pre-wrap">{study.findings}</p>
                    </div>
                  ) : null}
                  {study.impression ? (
                    <div>
                      <p className="text-muted-foreground mb-1 text-xs font-medium">
                        Impression
                      </p>
                      <p className="font-medium whitespace-pre-wrap">{study.impression}</p>
                    </div>
                  ) : null}
                  {study.recommendation ? (
                    <div>
                      <p className="text-muted-foreground mb-1 text-xs font-medium">
                        Recommendation
                      </p>
                      <p className="whitespace-pre-wrap">{study.recommendation}</p>
                    </div>
                  ) : null}
                  <p className="text-muted-foreground border-t pt-2 text-[11px]">
                    Reported {study.reportedAt ? formatDateTime(study.reportedAt) : "—"}
                    {study.reportedBy ? ` by ${study.reportedBy.name}` : ""}
                    {study.status === "REPORTED" ? " · draft, not yet signed" : ""}
                  </p>
                </>
              ) : (
                <p className="text-muted-foreground">
                  {study.status === "REQUESTED" || study.status === "SCHEDULED"
                    ? "The study has not been performed yet."
                    : "Performed — awaiting the radiologist's report."}
                </p>
              )}
            </CardContent>
          </Card>

          {alerts.length > 0 ? (
            <Card className="border-destructive/40">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Critical finding</CardTitle>
              </CardHeader>
              <CardContent>
                <CriticalAlertList alerts={alerts} canAcknowledge={context.can("emr:read")} />
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Study details</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-xs sm:grid-cols-2">
              <p>
                <span className="text-muted-foreground">Requested </span>
                {formatDateTime(study.order.orderedAt)}
              </p>
              <p>
                <span className="text-muted-foreground">Priority </span>
                <Badge variant={study.order.priority === "ROUTINE" ? "outline" : "destructive"}>
                  {study.order.priority}
                </Badge>
              </p>
              <p>
                <span className="text-muted-foreground">Scheduled </span>
                {study.scheduledFor ? formatDateTime(study.scheduledFor) : "—"}
              </p>
              <p>
                <span className="text-muted-foreground">Performed </span>
                {study.performedAt ? formatDateTime(study.performedAt) : "—"}
                {study.performedBy ? ` · ${study.performedBy.name}` : ""}
              </p>
              <p>
                <span className="text-muted-foreground">Contrast </span>
                {study.contrastUsed ? "Yes" : "No"}
              </p>
              <p>
                <span className="text-muted-foreground">Dose </span>
                {study.doseMgy ? `${study.doseMgy} mGy` : "—"}
              </p>
              {study.order.encounter ? (
                <Link
                  href={`/encounters/${study.order.encounter.id}`}
                  className="flex items-center gap-1 hover:underline"
                >
                  <Stethoscope className="size-3" /> Chart {study.order.encounter.encounterNo}
                </Link>
              ) : null}
              {study.exam?.preparation ? (
                <p className="sm:col-span-2">
                  <span className="text-muted-foreground">Preparation </span>
                  {study.exam.preparation}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              <Link
                href={`/patients/${study.order.patient.id}`}
                className="font-medium hover:underline"
              >
                {patientName}
              </Link>
              <p className="text-muted-foreground font-mono text-[10px]">
                {study.order.patient.mrn}
              </p>
              <p className="text-muted-foreground capitalize">
                {study.order.patient.gender.toLowerCase()}
              </p>
              {study.order.admission ? (
                <Link
                  href={`/ipd/${study.order.admission.id}`}
                  className="block text-[11px] hover:underline"
                >
                  Inpatient {study.order.admission.admissionNo}
                </Link>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Clinical question</CardTitle>
            </CardHeader>
            <CardContent className="text-xs">
              <p className="text-muted-foreground whitespace-pre-wrap">
                {study.clinicalNotes || study.order.details || "None recorded."}
              </p>
              <p className="text-muted-foreground mt-2 text-[11px]">
                Ordered by {study.order.orderedBy?.name ?? "—"}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

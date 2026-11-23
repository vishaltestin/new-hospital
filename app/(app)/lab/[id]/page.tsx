import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, FlaskConical, Printer, Stethoscope } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { CriticalAlertList } from "@/components/diagnostics/alert-list"
import { CancelOrderButton, ResultEntry, SampleActions } from "@/components/diagnostics/lab-bench"
import { LabStatusBadge } from "@/components/diagnostics/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import { getLabOrder, listCriticalAlerts } from "@/lib/queries/diagnostics"
import { logPhiView } from "@/lib/audit/phi"
import { formatDateTime } from "@/lib/format"

export const metadata: Metadata = { title: "Lab order" }
export const dynamic = "force-dynamic"

export default async function LabOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePermission("lab:read", { nextPath: "/lab" })
  const { id } = await params

  const order = await getLabOrder(context, id)
  if (!order) notFound()

  await logPhiView(context, {
    patientId: order.patient.id,
    entityLabel: `lab order ${order.orderNo}`,
    path: `/lab/${order.id}`,
  })

  const alerts = order.alerts.length
    ? await listCriticalAlerts(context, { status: "open" })
    : []

  const patientName = `${order.patient.firstName} ${order.patient.lastName}`.trim()
  const cancelled = order.status === "CANCELLED"
  const verified = order.progress.allVerified

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Lab order ${order.orderNo}`}
        description={`${order.progress.total} test${order.progress.total === 1 ? "" : "s"} · ${order.progress.label.toLowerCase()}`}
        icon={FlaskConical}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Laboratory", href: "/lab" },
          { label: order.orderNo },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/lab">
                <ArrowLeft /> Worklist
              </Link>
            </Button>
            {!cancelled && !verified && context.can("lab:order") ? (
              <CancelOrderButton orderId={order.id} />
            ) : null}
            {!cancelled && order.progress.verified + order.progress.resulted > 0 ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/print/lab/${order.id}`} target="_blank">
                  <Printer /> {verified ? "Print report" : "Print provisional"}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Specimen</CardTitle>
              <div className="flex items-center gap-1.5">
                <LabStatusBadge status={order.status} />
                {order.priority !== "ROUTINE" ? (
                  <Badge variant="destructive" className="text-[10px]">
                    {order.priority}
                  </Badge>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {order.sample ? (
                <>
                  <SampleActions
                    orderId={order.id}
                    sampleNo={order.sample.sampleNo}
                    status={order.sample.status}
                    specimen={order.sample.specimen}
                    canCollect={context.can("lab:collect") && !cancelled}
                  />
                  {order.sample.rejectionReason ? (
                    <p className="text-destructive text-xs">
                      Rejected: {order.sample.rejectionReason}
                    </p>
                  ) : null}
                  <p className="text-muted-foreground text-[11px]">
                    {order.sample.collectedAt
                      ? `Collected ${formatDateTime(order.sample.collectedAt)}${
                          order.sample.collectedBy ? ` by ${order.sample.collectedBy.name}` : ""
                        }`
                      : "Not collected yet."}
                    {order.sample.receivedAt
                      ? ` · received in lab ${formatDateTime(order.sample.receivedAt)}`
                      : ""}
                  </p>
                </>
              ) : (
                <p className="text-muted-foreground text-xs">No specimen attached to this order.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Results</CardTitle>
            </CardHeader>
            <CardContent>
              {cancelled ? (
                <p className="text-muted-foreground text-xs">
                  This order was cancelled{order.cancelReason ? `: ${order.cancelReason}` : "."}
                </p>
              ) : (
                <ResultEntry
                  orderId={order.id}
                  items={order.labItems.map((item) => ({
                    id: item.id,
                    testCode: item.testCode,
                    testName: item.testName,
                    category: item.category,
                    resultKind: item.resultKind,
                    unit: item.unit,
                    refLow: item.refLow == null ? null : Number(item.refLow),
                    refHigh: item.refHigh == null ? null : Number(item.refHigh),
                    refText: item.refText,
                    value: item.value == null ? null : Number(item.value),
                    valueText: item.valueText,
                    flag: item.flag,
                    status: item.status,
                    remarks: item.remarks,
                    resultedAt: item.resultedAt,
                    verifiedAt: item.verifiedAt,
                    resultedBy: item.resultedBy,
                    verifiedBy: item.verifiedBy,
                    alerts: item.alerts,
                  }))}
                  canResult={context.can("lab:result")}
                  canVerify={context.can("lab:verify")}
                />
              )}
            </CardContent>
          </Card>

          {alerts.length > 0 ? (
            <Card className="border-destructive/40">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Critical results</CardTitle>
              </CardHeader>
              <CardContent>
                <CriticalAlertList
                  alerts={alerts.filter((alert) =>
                    order.alerts.some((open) => open.id === alert.id)
                  )}
                  canAcknowledge={context.can("emr:read")}
                />
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              <Link href={`/patients/${order.patient.id}`} className="font-medium hover:underline">
                {patientName}
              </Link>
              <p className="text-muted-foreground font-mono text-[10px]">{order.patient.mrn}</p>
              <p className="text-muted-foreground capitalize">
                {order.patient.gender.toLowerCase()} ·{" "}
                {formatDateTime(order.patient.dateOfBirth).split(",")[0]}
              </p>
              {order.admission ? (
                <Link
                  href={`/ipd/${order.admission.id}`}
                  className="block text-[11px] hover:underline"
                >
                  Inpatient {order.admission.admissionNo}
                  {order.admission.ward ? ` · ${order.admission.ward.name}` : ""}
                </Link>
              ) : null}
              {order.encounter ? (
                <Link
                  href={`/encounters/${order.encounter.id}`}
                  className="flex items-center gap-1 text-[11px] hover:underline"
                >
                  <Stethoscope className="size-3" /> Chart {order.encounter.encounterNo}
                </Link>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Order</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <p>
                <span className="text-muted-foreground">Ordered by </span>
                {order.orderedBy?.name ?? "—"}
              </p>
              <p>
                <span className="text-muted-foreground">Ordered </span>
                {formatDateTime(order.orderedAt)}
              </p>
              {order.details ? (
                <p className="text-muted-foreground border-t pt-1.5 whitespace-pre-wrap">
                  {order.details}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

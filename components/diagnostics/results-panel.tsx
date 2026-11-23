import Link from "next/link"
import { FlaskConical, ScanLine } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  CriticalBadge,
  ImagingStatusBadge,
  LabStatusBadge,
  ResultFlagBadge,
} from "@/components/diagnostics/status-badges"
import { formatResultValue } from "@/lib/diagnostics/results"
import { formatDate, formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { DataGrid } from "@/components/data-grid"

export interface ChartLabOrder {
  id: string
  orderNo: string
  summary: string
  priority: string
  status: string
  orderedAt: Date
  labItems: {
    id: string
    testName: string
    unit: string | null
    value: unknown
    valueText: string | null
    resultKind: string
    refLow: unknown
    refHigh: unknown
    refText: string | null
    flag: string | null
    status: string
  }[]
}

export interface ChartStudy {
  id: string
  examName: string
  modality: string
  status: string
  impression: string | null
  findings: string | null
  isCritical: boolean
  reportedAt: Date | null
  order: { id: string; orderNo: string }
}

function toNumber(value: unknown): number | null {
  if (value == null) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Read-only diagnostics for a chart. Only verified values are shown as final;
 * anything still in the lab is listed with its status so the clinician knows to
 * chase it rather than assume it was never ordered.
 */
export function ResultsPanel({
  labOrders,
  studies,
  compact = false,
}: {
  labOrders: ChartLabOrder[]
  studies: ChartStudy[]
  compact?: boolean
}) {
  const nothing = labOrders.length === 0 && studies.length === 0

  if (nothing) {
    return (
      <p className="py-3 text-xs text-muted-foreground">
        No laboratory or imaging activity recorded.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      {labOrders.map((order) => (
        <div key={order.id} className="rounded-md border p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <FlaskConical className="size-3.5 text-muted-foreground" />
            <Link
              href={`/lab/${order.id}`}
              className="font-mono text-[11px] font-medium hover:underline"
            >
              {order.orderNo}
            </Link>
            <span className="text-xs">{order.summary}</span>
            <LabStatusBadge status={order.status} />
            {order.priority !== "ROUTINE" ? (
              <span className="text-[10px] font-medium text-destructive">
                {order.priority}
              </span>
            ) : null}
            <span className="ml-auto text-[10px] text-muted-foreground">
              {formatDateTime(order.orderedAt)}
            </span>
          </div>

          <DataGrid
            bare
            dense
            searchable={false}
            className="mt-1.5"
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
              { id: "flag", header: "Flag", align: "right", sortable: false },
            ]}
            rows={order.labItems.map((item) => {
              const flagged =
                item.flag === "CRITICAL_LOW" || item.flag === "CRITICAL_HIGH"
              return {
                id: item.id,
                cells: {
                  test: item.testName,
                  result: (
                    <span
                      className={cn(
                        flagged && "font-semibold text-destructive",
                        item.flag === "HIGH" || item.flag === "LOW"
                          ? "text-amber-700 dark:text-amber-400"
                          : ""
                      )}
                    >
                      {item.status === "VERIFIED" || item.status === "RESULTED"
                        ? formatResultValue({
                            valueKind: item.resultKind as "NUMERIC" | "TEXT",
                            value: toNumber(item.value),
                            valueText: item.valueText,
                            unit: item.unit,
                          })
                        : "pending"}
                    </span>
                  ),
                  reference: (
                    <span className="text-xs text-muted-foreground">
                      {item.refLow != null && item.refHigh != null
                        ? `${toNumber(item.refLow)}–${toNumber(item.refHigh)}`
                        : (item.refText ?? "")}
                    </span>
                  ),
                  flag: <ResultFlagBadge flag={item.flag} />,
                },
              }
            })}
          />
        </div>
      ))}

      {studies.map((study) => (
        <div key={study.id} className="rounded-md border p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <ScanLine className="size-3.5 text-muted-foreground" />
            <Link
              href={`/radiology/${study.id}`}
              className="font-mono text-[11px] font-medium hover:underline"
            >
              {study.order.orderNo}
            </Link>
            <span className="text-xs">{study.examName}</span>
            <ImagingStatusBadge status={study.status} />
            {study.isCritical ? <CriticalBadge label="Critical" /> : null}
            <span className="ml-auto text-[10px] text-muted-foreground">
              {study.reportedAt
                ? formatDate(study.reportedAt)
                : "awaiting report"}
            </span>
          </div>
          {study.status === "VERIFIED" || study.status === "REPORTED" ? (
            <>
              {!compact && study.findings ? (
                <p className="mt-1 text-[11px] whitespace-pre-wrap text-muted-foreground">
                  {study.findings}
                </p>
              ) : null}
              {study.impression ? (
                <p className="mt-1 text-[11px]">
                  <span className="font-medium">Impression: </span>
                  {study.impression}
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      ))}

      {labOrders.length > 0 ? (
        <Button asChild size="xs" variant="ghost" className="text-[11px]">
          <Link href="/lab">Open the lab worklist</Link>
        </Button>
      ) : null}
    </div>
  )
}

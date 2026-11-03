"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Activity, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { recordVitals } from "@/lib/actions/emr"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

export interface VitalsRow {
  id: string
  recordedAt: Date
  temperatureC: unknown
  pulse: number | null
  respRate: number | null
  systolic: number | null
  diastolic: number | null
  spo2: number | null
  recordedBy: { name: string } | null
}

const FIELDS = [
  { key: "temperatureC", label: "Temp °C", step: "0.1", width: "w-16" },
  { key: "pulse", label: "Pulse", step: "1", width: "w-14" },
  { key: "respRate", label: "RR", step: "1", width: "w-12" },
  { key: "systolic", label: "SBP", step: "1", width: "w-14" },
  { key: "diastolic", label: "DBP", step: "1", width: "w-14" },
  { key: "spo2", label: "SpO₂", step: "1", width: "w-14" },
] as const

type Draft = Record<string, string>

function isAbnormal(key: string, value: number): boolean {
  switch (key) {
    case "temperatureC":
      return value >= 38 || value < 35.5
    case "pulse":
      return value > 100 || value < 60
    case "respRate":
      return value > 20 || value < 12
    case "systolic":
      return value >= 140 || value < 90
    case "diastolic":
      return value >= 90 || value < 60
    case "spo2":
      return value < 94
    default:
      return false
  }
}

export function VitalsPanel({
  patientId,
  encounterId,
  admissionId,
  vitals,
  canRecord,
}: {
  patientId: string
  encounterId?: string
  admissionId?: string
  vitals: VitalsRow[]
  canRecord: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [draft, setDraft] = useState<Draft>({})

  function record() {
    const payload: Record<string, unknown> = {
      patientId,
      encounterId,
      admissionId,
    }
    for (const field of FIELDS) {
      const raw = draft[field.key]
      if (raw !== undefined && raw !== "") {
        payload[field.key] = Number(raw)
      }
    }

    startTransition(async () => {
      const result = await recordVitals(
        payload as Parameters<typeof recordVitals>[0]
      )
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Recorded")
      setDraft({})
      router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      {canRecord ? (
        <div className="space-y-2 rounded-md border border-dashed p-2.5">
          <div className="flex flex-wrap items-end gap-2">
            {FIELDS.map((field) => (
              <div key={field.key} className="space-y-1">
                <Label className="text-[10px]">{field.label}</Label>
                <Input
                  type="number"
                  step={field.step}
                  value={draft[field.key] ?? ""}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      [field.key]: event.target.value,
                    }))
                  }
                  className={cn("h-8 tabular-nums", field.width)}
                />
              </div>
            ))}
            <Button
              size="sm"
              disabled={isPending || Object.keys(draft).length === 0}
              onClick={record}
              className="ml-auto"
            >
              {isPending ? <Loader2 className="animate-spin" /> : <Activity />}
              Record
            </Button>
          </div>
        </div>
      ) : null}

      {vitals.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No observations recorded.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5 text-left font-medium">Time</th>
                <th className="px-2 py-1.5 text-right font-medium">Temp</th>
                <th className="px-2 py-1.5 text-right font-medium">Pulse</th>
                <th className="px-2 py-1.5 text-right font-medium">RR</th>
                <th className="px-2 py-1.5 text-right font-medium">BP</th>
                <th className="px-2 py-1.5 text-right font-medium">SpO₂</th>
                <th className="px-2 py-1.5 text-left font-medium">By</th>
              </tr>
            </thead>
            <tbody>
              {vitals.map((row) => {
                const temp =
                  row.temperatureC === null ? null : Number(row.temperatureC)
                return (
                  <tr key={row.id} className="border-t">
                    <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
                      {formatDateTime(row.recordedAt)}
                    </td>
                    <td
                      className={cn(
                        "px-2 py-1.5 text-right tabular-nums",
                        temp !== null &&
                          isAbnormal("temperatureC", temp) &&
                          "font-medium text-destructive"
                      )}
                    >
                      {temp ?? "—"}
                    </td>
                    <td
                      className={cn(
                        "px-2 py-1.5 text-right tabular-nums",
                        row.pulse !== null &&
                          isAbnormal("pulse", row.pulse) &&
                          "font-medium text-destructive"
                      )}
                    >
                      {row.pulse ?? "—"}
                    </td>
                    <td
                      className={cn(
                        "px-2 py-1.5 text-right tabular-nums",
                        row.respRate !== null &&
                          isAbnormal("respRate", row.respRate) &&
                          "font-medium text-destructive"
                      )}
                    >
                      {row.respRate ?? "—"}
                    </td>
                    <td
                      className={cn(
                        "px-2 py-1.5 text-right tabular-nums",
                        row.systolic !== null &&
                          isAbnormal("systolic", row.systolic) &&
                          "font-medium text-destructive"
                      )}
                    >
                      {row.systolic && row.diastolic
                        ? `${row.systolic}/${row.diastolic}`
                        : "—"}
                    </td>
                    <td
                      className={cn(
                        "px-2 py-1.5 text-right tabular-nums",
                        row.spo2 !== null &&
                          isAbnormal("spo2", row.spo2) &&
                          "font-medium text-destructive"
                      )}
                    >
                      {row.spo2 ?? "—"}
                    </td>
                    <td className="px-2 py-1.5 text-muted-foreground">
                      {row.recordedBy?.name ?? "—"}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

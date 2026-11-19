"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Activity, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { VitalsTrend } from "@/components/emr/vitals-trend"
import { VitalsQuickStats } from "@/components/emr/vitals-quick-stats"
import { recordVitals } from "@/lib/actions/emr"
import { formatDateTime } from "@/lib/format"
import { bmi, bmiBand, bmiInterpretable, toVitalsPoints } from "@/lib/clinical/vitals"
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
  weightKg?: unknown
  heightCm?: unknown
  painScore?: number | null
  randomGlucose?: unknown
  recordedBy: { name: string } | null
}

const PRIMARY_FIELDS = [
  { key: "temperatureC", label: "Temp °C", step: "0.1", width: "w-16" },
  { key: "pulse", label: "Pulse", step: "1", width: "w-14" },
  { key: "respRate", label: "RR", step: "1", width: "w-12" },
  { key: "systolic", label: "SBP", step: "1", width: "w-14" },
  { key: "diastolic", label: "DBP", step: "1", width: "w-14" },
  { key: "spo2", label: "SpO₂", step: "1", width: "w-14" },
] as const

/**
 * Weight and height are what the growth/BMI chart is made of, and a visit where
 * nobody stood the patient on the scales is the most common reason a trend chart
 * never fills. They sit in their own row, away from the acute numbers, so they
 * are asked every time rather than when someone remembers.
 */
const MEASUREMENT_FIELDS = [
  { key: "weightKg", label: "Weight kg", step: "0.1", width: "w-20" },
  { key: "heightCm", label: "Height cm", step: "0.5", width: "w-20" },
  { key: "painScore", label: "Pain 0–10", step: "1", width: "w-16" },
  { key: "randomGlucose", label: "Glucose", step: "1", width: "w-20" },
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
  ageYears = null,
}: {
  patientId: string
  encounterId?: string
  admissionId?: string
  vitals: VitalsRow[]
  canRecord: boolean
  /** Patient age in years — decides whether BMI can be interpreted. */
  ageYears?: number | null
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [draft, setDraft] = useState<Draft>({})

  const points = toVitalsPoints(vitals)
  const draftBmi = bmi(draft.weightKg, draft.heightCm)
  const draftBand = draftBmi !== null && bmiInterpretable(ageYears) ? bmiBand(draftBmi) : null

  function record() {
    const payload: Record<string, unknown> = {
      patientId,
      encounterId,
      admissionId,
    }
    for (const field of [...PRIMARY_FIELDS, ...MEASUREMENT_FIELDS]) {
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
      toast.success(
        draftBmi !== null ? `Recorded — BMI ${draftBmi}` : (result.message ?? "Recorded")
      )
      setDraft({})
      router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      {canRecord ? (
        <div className="space-y-2 rounded-md border border-dashed p-2.5">
          <div className="flex flex-wrap items-end gap-2">
            {PRIMARY_FIELDS.map((field) => (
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
          </div>

          <div className="flex flex-wrap items-end gap-2 border-t pt-2">
            {MEASUREMENT_FIELDS.map((field) => (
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

            <div className="space-y-1">
              <Label className="text-[10px]">BMI</Label>
              <div
                className={cn(
                  "flex h-8 items-center rounded-md border bg-muted/40 px-2 text-xs tabular-nums",
                  draftBmi === null && "text-muted-foreground"
                )}
                aria-live="polite"
              >
                {draftBmi === null ? (
                  "—"
                ) : (
                  <>
                    <span className="font-medium">{draftBmi}</span>
                    {draftBand ? (
                      <span
                        className={cn(
                          "ml-1.5 text-[10px]",
                          draftBand.tone === "good" && "text-emerald-600 dark:text-emerald-400",
                          draftBand.tone === "warn" && "text-amber-600 dark:text-amber-400",
                          draftBand.tone === "caution" && "text-amber-600 dark:text-amber-400",
                          draftBand.tone === "bad" && "text-rose-600 dark:text-rose-400"
                        )}
                      >
                        {draftBand.label}
                      </span>
                    ) : null}
                  </>
                )}
              </div>
            </div>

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
          <p className="text-[10px] text-muted-foreground">
            Weight and height drive the BMI and the growth trend. Height changes slowly — enter it
            when it is measured, and the chart carries the last one forward.
          </p>
        </div>
      ) : null}

      {vitals.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No observations recorded.
        </p>
      ) : (
        <>
          <VitalsQuickStats points={points} ageYears={ageYears} />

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
                  <th className="px-2 py-1.5 text-right font-medium">Wt</th>
                  <th className="px-2 py-1.5 text-right font-medium">Ht</th>
                  <th className="px-2 py-1.5 text-right font-medium">BMI</th>
                  <th className="px-2 py-1.5 text-left font-medium">By</th>
                </tr>
              </thead>
              <tbody>
                {vitals.map((row) => {
                  const point = points.find((entry) => entry.id === row.id)
                  const temp =
                    row.temperatureC === null ? null : Number(row.temperatureC)
                  const band = point?.bmi !== null && point?.bmi !== undefined && bmiInterpretable(ageYears)
                    ? bmiBand(point.bmi)
                    : null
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
                        {row.systolic !== null && row.diastolic !== null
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
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {point?.weightKg ?? "—"}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {point?.heightCm ?? "—"}
                      </td>
                      <td
                        className={cn(
                          "px-2 py-1.5 text-right tabular-nums",
                          band?.tone === "good" && "text-emerald-600 dark:text-emerald-400",
                          (band?.tone === "warn" || band?.tone === "caution") &&
                            "text-amber-600 dark:text-amber-400",
                          band?.tone === "bad" && "text-rose-600 dark:text-rose-400"
                        )}
                        title={band ? band.label : undefined}
                      >
                        {point?.bmi ?? "—"}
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

          <VitalsTrend points={points} ageYears={ageYears} />
        </>
      )}
    </div>
  )
}

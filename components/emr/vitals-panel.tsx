"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Activity, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { VitalsTrend } from "@/components/emr/vitals-trend"
import { VitalsQuickStats } from "@/components/emr/vitals-quick-stats"
import { recordVitals } from "@/lib/actions/emr"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"
import { vitalSignsSchema } from "@/lib/validation/clinical"
import { formatDateTime } from "@/lib/format"
import {
  bmi,
  bmiBand,
  bmiInterpretable,
  toVitalsPoints,
} from "@/lib/clinical/vitals"
import { cn } from "@/lib/utils"
import { DataGrid } from "@/components/data-grid"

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

const VITAL_KEYS = [...PRIMARY_FIELDS, ...MEASUREMENT_FIELDS].map(
  (field) => field.key
)
const EMPTY_DRAFT: Draft = Object.fromEntries(VITAL_KEYS.map((key) => [key, ""]))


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
  // Every vital is range-checked by vitalSignsSchema as it is typed.
  const fm = useZodForm(vitalSignsSchema, { defaultValues: EMPTY_DRAFT })
  const [draft, setDraft] = useFormValues(fm)
  const hasAnyValue = VITAL_KEYS.some((key) => (draft[key] ?? "").trim() !== "")

  const points = toVitalsPoints(vitals)
  const draftBmi = bmi(draft.weightKg, draft.heightCm)
  const draftBand =
    draftBmi !== null && bmiInterpretable(ageYears) ? bmiBand(draftBmi) : null

  const record = fm.handleSubmit(() => {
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
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(
        draftBmi !== null
          ? `Recorded — BMI ${draftBmi}`
          : (result.message ?? "Recorded")
      )
      fm.reset(EMPTY_DRAFT)
      router.refresh()
    })
  })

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
                  aria-invalid={Boolean(fm.formState.errors[field.key])}
                  className={cn("h-8 tabular-nums", field.width)}
                />
                <FieldError control={fm.control} name={field.key} />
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
                  aria-invalid={Boolean(fm.formState.errors[field.key])}
                  className={cn("h-8 tabular-nums", field.width)}
                />
                <FieldError control={fm.control} name={field.key} />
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
                          draftBand.tone === "good" &&
                            "text-emerald-600 dark:text-emerald-400",
                          draftBand.tone === "warn" &&
                            "text-amber-600 dark:text-amber-400",
                          draftBand.tone === "caution" &&
                            "text-amber-600 dark:text-amber-400",
                          draftBand.tone === "bad" &&
                            "text-rose-600 dark:text-rose-400"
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
              disabled={isPending || !hasAnyValue}
              onClick={record}
              className="ml-auto"
            >
              {isPending ? <Loader2 className="animate-spin" /> : <Activity />}
              Record
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Weight and height drive the BMI and the growth trend. Height changes
            slowly — enter it when it is measured, and the chart carries the
            last one forward.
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

          <DataGrid
            columns={[
              { id: "time", header: "Time" },
              { id: "temp", header: "Temp", align: "right" },
              { id: "pulse", header: "Pulse", align: "right" },
              { id: "rr", header: "RR", align: "right" },
              { id: "bp", header: "BP", align: "right" },
              { id: "spo", header: "SpO₂", align: "right" },
              { id: "wt", header: "Wt", align: "right" },
              { id: "ht", header: "Ht", align: "right" },
              { id: "bmi", header: "BMI", align: "right" },
              { id: "by", header: "By" },
            ]}
            rows={vitals.map((row) => {
              const point = points.find((entry) => entry.id === row.id)
              const temp =
                row.temperatureC === null ? null : Number(row.temperatureC)
              const band =
                point?.bmi !== null &&
                point?.bmi !== undefined &&
                bmiInterpretable(ageYears)
                  ? bmiBand(point.bmi)
                  : null
              return {
                id: String(row.id),
                className: "border-t",
                cells: {
                  time: <>{formatDateTime(row.recordedAt)}</>,
                  temp: <>{temp ?? "—"}</>,
                  pulse: <>{row.pulse ?? "—"}</>,
                  rr: <>{row.respRate ?? "—"}</>,
                  bp: (
                    <>
                      {row.systolic !== null && row.diastolic !== null
                        ? `${row.systolic}/${row.diastolic}`
                        : "—"}
                    </>
                  ),
                  spo: <>{row.spo2 ?? "—"}</>,
                  wt: <>{point?.weightKg ?? "—"}</>,
                  ht: <>{point?.heightCm ?? "—"}</>,
                  bmi: (
                    <>
                      {point?.bmi ?? "—"}
                      {band ? (
                        <span
                          className={cn(
                            "ml-1 text-[10px]",
                            band.tone === "good" && "text-emerald-600 dark:text-emerald-400",
                            (band.tone === "warn" || band.tone === "caution") &&
                              "text-amber-600 dark:text-amber-400",
                            band.tone === "bad" && "text-rose-600 dark:text-rose-400"
                          )}
                        >
                          {band.label}
                        </span>
                      ) : null}
                    </>
                  ),
                  by: <>{row.recordedBy?.name ?? "—"}</>,
                },
              }
            })}
          />

          <VitalsTrend points={points} ageYears={ageYears} />
        </>
      )}
    </div>
  )
}

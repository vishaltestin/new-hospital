"use client"

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import { BMI_BANDS, bmiBand, bmiInterpretable, type VitalsPoint } from "@/lib/clinical/vitals"
import { cn } from "@/lib/utils"

/**
 * The two charts a doctor actually looks at: weight/BMI over time, and blood
 * pressure over time. Both are drawn from the same observation rows as the
 * table above them, so they cannot disagree with it.
 *
 * For a child the BMI line is plotted but not labelled with a band — see
 * `bmiInterpretable`.
 */
export function VitalsTrend({
  points,
  ageYears,
}: {
  points: VitalsPoint[]
  ageYears: number | null
}) {
  const weighed = points.filter((point) => point.weightKg !== null)
  const bp = points.filter((point) => point.systolic !== null && point.diastolic !== null)

  if (weighed.length < 2 && bp.length < 2) {
    return (
      <p className="rounded-md border border-dashed px-3 py-4 text-xs text-muted-foreground">
        A trend appears once there are two or more readings. Weigh and measure the patient at this
        visit and the chart starts here.
      </p>
    )
  }

  const interpretable = bmiInterpretable(ageYears)
  const latestBmi = [...points].reverse().find((point) => point.bmi !== null)?.bmi ?? null
  const band = interpretable && latestBmi !== null ? bmiBand(latestBmi) : null

  return (
    <div className="space-y-3">
      {weighed.length >= 2 ? (
        <div>
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-xs font-medium">Weight &amp; BMI</p>
            {latestBmi !== null ? (
              <p className="text-[11px] text-muted-foreground">
                BMI{" "}
                <span className="font-medium tabular-nums text-foreground">{latestBmi}</span>
                {band ? (
                  <>
                    {" · "}
                    <span
                      className={cn(
                        band.tone === "good" && "text-emerald-600 dark:text-emerald-400",
                        band.tone === "warn" && "text-amber-600 dark:text-amber-400",
                        band.tone === "caution" && "text-amber-600 dark:text-amber-400",
                        band.tone === "bad" && "text-rose-600 dark:text-rose-400"
                      )}
                    >
                      {band.label}
                    </span>
                    <span className="text-muted-foreground"> (Asian-Indian cut-offs)</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">
                    {" "}
                    · not interpreted under 18 — paediatric BMI needs age-and-sex percentile curves
                  </span>
                )}
              </p>
            ) : null}
          </div>

          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weighed} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis
                  dataKey="recordedAt"
                  tickFormatter={(value: string) =>
                    new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
                  }
                  tick={{ fontSize: 10 }}
                  stroke="currentColor"
                  className="text-muted-foreground"
                />
                <YAxis
                  yAxisId="kg"
                  tick={{ fontSize: 10 }}
                  stroke="currentColor"
                  className="text-muted-foreground"
                  domain={["dataMin - 2", "dataMax + 2"]}
                />
                <Tooltip
                  labelFormatter={(value) => new Date(String(value)).toLocaleString("en-IN")}
                  formatter={(value, name) => [
                    `${Number(value ?? 0)}${name === "BMI" ? "" : " kg"}`,
                    String(name),
                  ]}
                  contentStyle={{ fontSize: 11 }}
                />
                <Line
                  yAxisId="kg"
                  type="monotone"
                  dataKey="weightKg"
                  name="Weight"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                  connectNulls
                />
                {interpretable ? (
                  <Line
                    yAxisId="kg"
                    type="monotone"
                    dataKey="bmi"
                    name="BMI"
                    stroke="var(--chart-3)"
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    dot={{ r: 2 }}
                    connectNulls
                  />
                ) : null}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : null}

      {bp.length >= 2 ? (
        <div>
          <p className="mb-1 text-xs font-medium">Blood pressure</p>
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={bp} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                {/* The normal adult band, so an outlier is visible without a table. */}
                <ReferenceArea y1={60} y2={90} fill="var(--chart-2)" fillOpacity={0.08} />
                <XAxis
                  dataKey="recordedAt"
                  tickFormatter={(value: string) =>
                    new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
                  }
                  tick={{ fontSize: 10 }}
                  stroke="currentColor"
                  className="text-muted-foreground"
                />
                <YAxis
                  tick={{ fontSize: 10 }}
                  stroke="currentColor"
                  className="text-muted-foreground"
                  domain={[40, "dataMax + 10"]}
                />
                <Tooltip
                  labelFormatter={(value) => new Date(String(value)).toLocaleString("en-IN")}
                  formatter={(value, name) => [`${Number(value ?? 0)} mmHg`, String(name)]}
                  contentStyle={{ fontSize: 11 }}
                />
                <Line
                  type="monotone"
                  dataKey="systolic"
                  name="Systolic"
                  stroke="var(--chart-4)"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="diastolic"
                  name="Diastolic"
                  stroke="var(--chart-2)"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground">
            Shaded band is the normal adult range (diastolic 60–90 mmHg).
          </p>
        </div>
      ) : null}
    </div>
  )
}

/** The little legend that makes the adult bands readable anywhere they are printed. */
export function BmiLegend() {
  return (
    <p className="text-[10px] text-muted-foreground">
      BMI bands (Asian-Indian):{" "}
      {BMI_BANDS.map((band, index) => (
        <span key={band.key}>
          {index > 0 ? " · " : ""}
          {band.label}{" "}
          {band.upTo === Number.POSITIVE_INFINITY
            ? "≥ 25"
            : `< ${band.upTo}`}
        </span>
      ))}
    </p>
  )
}

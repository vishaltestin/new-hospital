import Link from "next/link"

import {
  bmiBand,
  bmiInterpretable,
  bsaMosteller,
  growthVelocity,
  isPaediatric,
  lastHeight,
  lastWeight,
  meanArterialPressure,
  weightChange,
  type VitalsPoint,
} from "@/lib/clinical/vitals"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

/**
 * The line a doctor reads before scrolling: what the patient weighs now, when
 * that was, how it has moved, and (for a child) how fast they are growing.
 *
 * Server component on purpose — it is read-only arithmetic over data the page
 * already loaded.
 */
export function VitalsQuickStats({
  points,
  ageYears,
}: {
  points: VitalsPoint[]
  ageYears: number | null
}) {
  const weight = lastWeight(points)
  const height = lastHeight(points)
  const latestBmi = [...points].reverse().find((point) => point.bmi !== null)?.bmi ?? null
  const band = latestBmi !== null && bmiInterpretable(ageYears) ? bmiBand(latestBmi) : null
  const change = weightChange(points, 180)
  const velocity = isPaediatric(ageYears) ? growthVelocity(points) : null
  const latest = [...points].reverse().find((point) => point.systolic !== null && point.diastolic !== null)
  const map =
    latest ? meanArterialPressure(latest.systolic, latest.diastolic) : null
  const bsa = bsaMosteller(weight?.value, height?.value)

  if (!weight && !height) {
    return (
      <p className="rounded-md bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
        No weight or height on file yet.{" "}
        <Link href="#observations" className="underline underline-offset-2">
          Record a measurement
        </Link>{" "}
        to start the growth and BMI trend.
      </p>
    )
  }

  return (
    <div className="flex flex-wrap items-stretch gap-2">
      {weight ? (
        <Stat
          label="Weight"
          value={`${weight.value} kg`}
          hint={`${formatDate(weight.at)}`}
          tone={change && change.percent <= -5 ? "warn" : undefined}
        />
      ) : null}
      {height ? (
        <Stat label="Height" value={`${height.value} cm`} hint={formatDate(height.at)} />
      ) : null}
      {latestBmi !== null ? (
        <Stat
          label="BMI"
          value={String(latestBmi)}
          hint={
            band
              ? band.label
              : bmiInterpretable(ageYears)
                ? "needs both weight and height"
                : "not interpreted under 18"
          }
          tone={
            band
              ? band.tone === "good"
                ? "good"
                : band.tone === "bad"
                  ? "bad"
                  : "warn"
              : undefined
          }
        />
      ) : null}
      {change ? (
        <Stat
          label={`Weight change · ${change.days}d`}
          value={`${change.deltaKg > 0 ? "+" : ""}${change.deltaKg} kg`}
          hint={`${change.percent > 0 ? "+" : ""}${change.percent}% since ${formatDate(change.from)}`}
          tone={change.percent <= -5 ? "warn" : undefined}
        />
      ) : null}
      {velocity && (velocity.kgPerMonth !== null || velocity.cmPerYear !== null) ? (
        <Stat
          label="Growth velocity"
          value={[
            velocity.kgPerMonth !== null
              ? `${velocity.kgPerMonth > 0 ? "+" : ""}${velocity.kgPerMonth} kg/mo`
              : null,
            velocity.cmPerYear !== null
              ? `${velocity.cmPerYear > 0 ? "+" : ""}${velocity.cmPerYear} cm/yr`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          hint={`over ${velocity.spanDays} days`}
        />
      ) : null}
      {bsa !== null ? <Stat label="BSA" value={`${bsa} m²`} hint="Mosteller" /> : null}
      {map !== null ? (
        <Stat
          label="MAP"
          value={`${map} mmHg`}
          hint={map < 65 ? "below 65 — review perfusion" : "perfusion ≥ 65"}
          tone={map < 65 ? "warn" : undefined}
        />
      ) : null}
    </div>
  )
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string
  value: string
  hint?: string
  tone?: "good" | "warn" | "bad"
}) {
  return (
    <div className="min-w-28 rounded-md border bg-card px-2.5 py-1.5">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={cn(
          "text-sm font-semibold tabular-nums",
          tone === "good" && "text-emerald-600 dark:text-emerald-400",
          tone === "warn" && "text-amber-600 dark:text-amber-400",
          tone === "bad" && "text-rose-600 dark:text-rose-400"
        )}
      >
        {value}
      </p>
      {hint ? <p className="text-[10px] text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

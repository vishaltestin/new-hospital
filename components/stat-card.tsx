import Link from "next/link"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export type StatTone =
  | "neutral"
  | "brand"
  | "success"
  | "warning"
  | "danger"
  | "info"

const TONE_STYLES: Record<StatTone, { icon: string }> = {
  neutral: { icon: "text-muted-foreground" },
  brand: { icon: "text-primary" },
  success: { icon: "text-emerald-600 dark:text-emerald-400" },
  warning: { icon: "text-amber-600 dark:text-amber-400" },
  danger: { icon: "text-rose-600 dark:text-rose-400" },
  info: { icon: "text-sky-600 dark:text-sky-400" },
}

/**
 * A single headline number. `tone` colours only the small label icon, so a
 * page of metrics stays calm and the numbers carry the weight.
 */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  trend,
  tone = "neutral",
  href,
  className,
}: {
  label: string
  value: string | number
  hint?: string
  icon?: LucideIcon
  trend?: { value: string; positive?: boolean }
  tone?: StatTone
  href?: string
  className?: string
}) {
  const styles = TONE_STYLES[tone]
  const body = (
    <>
      <p className="flex items-center gap-1.5 text-[0.8rem] text-muted-foreground">
        {Icon ? <Icon className={cn("size-3.5 shrink-0", styles.icon)} strokeWidth={2} /> : null}
        <span className="truncate">{label}</span>
      </p>
      <p className="mt-2 text-[1.6rem] leading-none font-semibold tracking-[-0.02em] tabular-nums text-foreground">
        {value}
      </p>
      {hint || trend ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {trend ? (
            <span
              className={cn(
                "font-medium",
                trend.positive
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-muted-foreground"
              )}
            >
              {trend.value}
            </span>
          ) : null}
          {hint ? <span className="line-clamp-2">{hint}</span> : null}
        </div>
      ) : null}
    </>
  )

  const classes = cn(
    "group relative block overflow-hidden rounded-lg border bg-card p-4 transition-colors",
    href && "hover:border-input hover:bg-muted/40",
    className
  )

  return href ? (
    <Link href={href} className={classes}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  )
}

import { cn } from "@/lib/utils"

/**
 * DigitalFueled mark: a solid clinical-blue tile carrying a "D" whose bowl
 * holds a medical cross. Flat colour only, so it prints and scales cleanly.
 */
export function LogoMark({
  className,
  title = "DigitalFueled",
}: {
  className?: string
  title?: string
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      role="img"
      aria-label={title}
      className={cn("size-8 shrink-0", className)}
    >
      <rect width="32" height="32" rx="7" fill="#1659C7" />
      <path
        d="M9.5 8.5h6a7.5 7.5 0 0 1 0 15h-6z"
        fill="none"
        stroke="white"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M15.5 12.6v6.8M12.1 16h6.8"
        stroke="white"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function Wordmark({
  className,
  subtitle,
  inverted = false,
}: {
  className?: string
  subtitle?: string
  inverted?: boolean
}) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="flex min-w-0 flex-col leading-tight">
        <span
          className={cn(
            "truncate text-[0.95rem] font-semibold tracking-[-0.01em]",
            inverted ? "text-white" : "text-foreground"
          )}
        >
          DigitalFueled
        </span>
        {subtitle ? (
          <span
            className={cn(
              "truncate text-xs",
              inverted ? "text-white/60" : "text-muted-foreground"
            )}
          >
            {subtitle}
          </span>
        ) : null}
      </span>
    </span>
  )
}

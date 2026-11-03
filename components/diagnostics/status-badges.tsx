import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import {
  FLAG_LABELS,
  IMAGING_STATUS_LABELS,
  LAB_STATUS_LABELS,
} from "@/lib/validation/diagnostics"

type Variant = "default" | "secondary" | "outline" | "destructive"

const FLAG_STYLES: Record<string, { variant: Variant; className?: string }> = {
  NORMAL: {
    variant: "secondary",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  },
  LOW: {
    variant: "secondary",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  HIGH: {
    variant: "secondary",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  CRITICAL_LOW: { variant: "destructive" },
  CRITICAL_HIGH: { variant: "destructive" },
  ABNORMAL: {
    variant: "secondary",
    className: "bg-orange-500/15 text-orange-700",
  },
}

export function ResultFlagBadge({ flag }: { flag: string | null }) {
  if (!flag) return null
  const config = FLAG_STYLES[flag] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn(
        "text-[10px] font-medium whitespace-nowrap",
        config.className
      )}
    >
      {FLAG_LABELS[flag as keyof typeof FLAG_LABELS] ?? flag}
    </Badge>
  )
}

const LAB_STYLES: Record<string, { variant: Variant; className?: string }> = {
  ORDERED: { variant: "outline" },
  COLLECTED: {
    variant: "secondary",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  IN_PROGRESS: {
    variant: "secondary",
    className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  },
  RESULTED: {
    variant: "secondary",
    className: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
  },
  VERIFIED: {
    variant: "secondary",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  },
  CANCELLED: {
    variant: "outline",
    className: "text-muted-foreground line-through",
  },
}

export function LabStatusBadge({ status }: { status: string }) {
  const config = LAB_STYLES[status] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn(
        "text-[10px] font-normal whitespace-nowrap",
        config.className
      )}
    >
      {LAB_STATUS_LABELS[status as keyof typeof LAB_STATUS_LABELS] ?? status}
    </Badge>
  )
}

const IMAGING_STYLES: Record<string, { variant: Variant; className?: string }> =
  {
    REQUESTED: { variant: "outline" },
    SCHEDULED: {
      variant: "secondary",
      className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    },
    PERFORMED: {
      variant: "secondary",
      className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
    },
    REPORTED: {
      variant: "secondary",
      className: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
    },
    VERIFIED: {
      variant: "secondary",
      className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    },
    CANCELLED: {
      variant: "outline",
      className: "text-muted-foreground line-through",
    },
  }

export function ImagingStatusBadge({ status }: { status: string }) {
  const config = IMAGING_STYLES[status] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn(
        "text-[10px] font-normal whitespace-nowrap",
        config.className
      )}
    >
      {IMAGING_STATUS_LABELS[status as keyof typeof IMAGING_STATUS_LABELS] ??
        status}
    </Badge>
  )
}

export function SampleStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; className?: string }> = {
    PENDING: {
      label: "Awaiting collection",
      className: "text-amber-700 dark:text-amber-400",
    },
    COLLECTED: {
      label: "Collected",
      className: "text-blue-700 dark:text-blue-400",
    },
    RECEIVED: {
      label: "In lab",
      className: "text-emerald-700 dark:text-emerald-400",
    },
    REJECTED: { label: "Rejected", className: "text-destructive" },
  }
  const config = map[status] ?? { label: status }
  return (
    <Badge
      variant="outline"
      className={cn("text-[10px] font-normal", config.className)}
    >
      {config.label}
    </Badge>
  )
}

export function CriticalBadge({ label = "Critical" }: { label?: string }) {
  return (
    <Badge variant="destructive" className="gap-1 text-[10px] font-medium">
      <span
        aria-hidden
        className="inline-block size-1.5 animate-pulse rounded-full bg-current"
      />
      {label}
    </Badge>
  )
}

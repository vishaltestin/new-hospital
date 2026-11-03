import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

type Variant = "default" | "secondary" | "outline" | "destructive"

const APPOINTMENT_VARIANTS: Record<
  string,
  { variant: Variant; className?: string }
> = {
  BOOKED: { variant: "outline" },
  CHECKED_IN: {
    variant: "secondary",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  IN_CONSULTATION: {
    variant: "secondary",
    className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  },
  COMPLETED: {
    variant: "secondary",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  },
  CANCELLED: {
    variant: "outline",
    className: "text-muted-foreground line-through",
  },
  NO_SHOW: { variant: "destructive" },
}

export function AppointmentStatusBadge({ status }: { status: string }) {
  const config = APPOINTMENT_VARIANTS[status] ?? {
    variant: "outline" as Variant,
  }
  return (
    <Badge
      variant={config.variant}
      className={cn(
        "text-[10px] font-normal whitespace-nowrap capitalize",
        config.className
      )}
    >
      {status.replace(/_/g, " ").toLowerCase()}
    </Badge>
  )
}

const TOKEN_VARIANTS: Record<string, { variant: Variant; className?: string }> =
  {
    WAITING: { variant: "outline" },
    CALLED: {
      variant: "secondary",
      className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    },
    IN_CONSULTATION: {
      variant: "secondary",
      className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
    },
    COMPLETED: {
      variant: "secondary",
      className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    },
    SKIPPED: { variant: "outline", className: "text-muted-foreground" },
  }

export function TokenStatusBadge({ status }: { status: string }) {
  const config = TOKEN_VARIANTS[status] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn(
        "text-[10px] font-normal whitespace-nowrap capitalize",
        config.className
      )}
    >
      {status.replace(/_/g, " ").toLowerCase()}
    </Badge>
  )
}

const BED_VARIANTS: Record<string, { variant: Variant; className?: string }> = {
  AVAILABLE: {
    variant: "secondary",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  },
  OCCUPIED: {
    variant: "secondary",
    className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  },
  RESERVED: {
    variant: "secondary",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  CLEANING: { variant: "outline" },
  BLOCKED: { variant: "destructive" },
}

export function BedStatusBadge({ status }: { status: string }) {
  const config = BED_VARIANTS[status] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn("text-[10px] font-normal capitalize", config.className)}
    >
      {status.toLowerCase()}
    </Badge>
  )
}

const NOTE_VARIANTS: Record<string, { variant: Variant; className?: string }> =
  {
    DRAFT: { variant: "outline" },
    SIGNED: {
      variant: "secondary",
      className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    },
    AMENDED: {
      variant: "secondary",
      className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    },
  }

export function NoteStatusBadge({ status }: { status: string }) {
  const config = NOTE_VARIANTS[status] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn("text-[10px] font-normal capitalize", config.className)}
    >
      {status.toLowerCase()}
    </Badge>
  )
}

const ORDER_VARIANTS: Record<string, { variant: Variant; className?: string }> =
  {
    ORDERED: { variant: "outline" },
    IN_PROGRESS: {
      variant: "secondary",
      className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
    },
    COMPLETED: {
      variant: "secondary",
      className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    },
    CANCELLED: {
      variant: "outline",
      className: "text-muted-foreground line-through",
    },
  }

export function OrderStatusBadge({ status }: { status: string }) {
  const config = ORDER_VARIANTS[status] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn("text-[10px] font-normal capitalize", config.className)}
    >
      {status.replace(/_/g, " ").toLowerCase()}
    </Badge>
  )
}

const PRIORITY_VARIANTS: Record<
  string,
  { variant: Variant; className?: string }
> = {
  ROUTINE: { variant: "outline" },
  URGENT: {
    variant: "secondary",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  STAT: { variant: "destructive" },
}

export function OrderPriorityBadge({ priority }: { priority: string }) {
  const config = PRIORITY_VARIANTS[priority] ?? {
    variant: "outline" as Variant,
  }
  return (
    <Badge
      variant={config.variant}
      className={cn("text-[10px] font-normal uppercase", config.className)}
    >
      {priority}
    </Badge>
  )
}

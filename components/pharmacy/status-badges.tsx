import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { TRANSFUSION_STATUS_LABELS } from "@/lib/validation/pharmacy"

type Variant = "default" | "secondary" | "outline" | "destructive"

function variantFor(status: string): { variant: Variant; className?: string } {
  const map: Record<string, { variant: Variant; className?: string }> = {
    PRESCRIBED: { variant: "outline" },
    PARTIALLY_DISPENSED: {
      variant: "secondary",
      className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    },
    DISPENSED: {
      variant: "secondary",
      className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    },
    CANCELLED: { variant: "outline", className: "text-muted-foreground line-through" },
    COMPLETED: {
      variant: "secondary",
      className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    },
    PARTIALLY_RETURNED: {
      variant: "secondary",
      className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    },
    RETURNED: { variant: "outline" },
    PENDING: { variant: "outline" },
    CHARGED: {
      variant: "secondary",
      className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    },
    WAIVED: { variant: "outline" },
  }
  return map[status] ?? { variant: "outline" }
}

export function PrescriptionStatusBadge({ status }: { status: string }) {
  const config = variantFor(status)
  return (
    <Badge
      variant={config.variant}
      className={cn("text-[10px] font-normal whitespace-nowrap", config.className)}
    >
      {status.replace(/_/g, " ").toLowerCase()}
    </Badge>
  )
}

export function DispenseStatusBadge({ status }: { status: string }) {
  const config = variantFor(status)
  return (
    <Badge
      variant={config.variant}
      className={cn("text-[10px] font-normal whitespace-nowrap", config.className)}
    >
      {status.replace(/_/g, " ").toLowerCase()}
    </Badge>
  )
}

export function ChargeStatusBadge({ status }: { status: string }) {
  const config = variantFor(status)
  return (
    <Badge variant={config.variant} className="text-[10px] font-normal">
      {status === "PENDING" ? "not billed" : status.toLowerCase()}
    </Badge>
  )
}

const EXPIRY_STYLES: Record<string, string> = {
  expired: "border-destructive/50 text-destructive",
  critical: "border-destructive/40 text-destructive",
  warning: "border-amber-500/50 text-amber-700 dark:text-amber-400",
  ok: "text-muted-foreground",
}

export function ExpiryBadge({
  bucket,
  days,
}: {
  bucket: string
  days: number
}) {
  const label =
    bucket === "expired"
      ? "expired"
      : days <= 0
        ? "today"
        : `${days}d`
  return (
    <Badge variant="outline" className={cn("text-[10px] font-normal", EXPIRY_STYLES[bucket])}>
      {label}
    </Badge>
  )
}

export function ControlledBadge() {
  return (
    <Badge variant="destructive" className="text-[10px] font-medium">
      Controlled
    </Badge>
  )
}

export function TransfusionStatusBadge({ status }: { status: string }) {
  const styles: Record<string, { variant: Variant; className?: string }> = {
    REQUESTED: { variant: "outline" },
    CROSSMATCHED: {
      variant: "secondary",
      className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    },
    RESERVED: {
      variant: "secondary",
      className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
    },
    ISSUED: {
      variant: "secondary",
      className: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
    },
    TRANSFUSED: {
      variant: "secondary",
      className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    },
    CANCELLED: { variant: "outline", className: "text-muted-foreground line-through" },
  }
  const config = styles[status] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn("text-[10px] font-normal whitespace-nowrap", config.className)}
    >
      {TRANSFUSION_STATUS_LABELS[status as keyof typeof TRANSFUSION_STATUS_LABELS] ?? status}
    </Badge>
  )
}

export function UrgencyBadge({ urgency }: { urgency: string }) {
  if (urgency === "ROUTINE") return null
  return (
    <Badge variant={urgency === "EMERGENCY" ? "destructive" : "secondary"} className="text-[10px]">
      {urgency}
    </Badge>
  )
}

export function BloodUnitStatusBadge({ status }: { status: string }) {
  const styles: Record<string, { variant: Variant; className?: string }> = {
    AVAILABLE: {
      variant: "secondary",
      className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    },
    RESERVED: {
      variant: "secondary",
      className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
    },
    ISSUED: {
      variant: "secondary",
      className: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
    },
    TRANSFUSED: { variant: "outline" },
    DISCARDED: { variant: "destructive" },
    EXPIRED: { variant: "destructive" },
  }
  const config = styles[status] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn("text-[10px] font-normal whitespace-nowrap", config.className)}
    >
      {status.toLowerCase()}
    </Badge>
  )
}

export function BloodGroupTag({ group }: { group: string }) {
  const label = group
    .replace("_POSITIVE", "+")
    .replace("_NEGATIVE", "−")
    .replace("AB", "AB")
  return (
    <span className="bg-muted inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-medium">
      {label}
    </span>
  )
}

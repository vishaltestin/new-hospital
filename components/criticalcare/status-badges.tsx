import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import {
  ER_DISPOSITION_LABELS,
  ER_STATUS_LABELS,
} from "@/lib/validation/criticalcare"
import { TRIAGE_SHORT } from "@/lib/criticalcare/rules"

type Variant = "default" | "secondary" | "outline" | "destructive"

const TRIAGE_TONE: Record<string, string> = {
  RESUSCITATION: "bg-red-600 text-white hover:bg-red-600",
  EMERGENT: "bg-orange-500 text-white hover:bg-orange-500",
  URGENT: "bg-amber-400 text-amber-950 hover:bg-amber-400",
  LESS_URGENT: "bg-emerald-500 text-white hover:bg-emerald-500",
  NON_URGENT: "bg-slate-400 text-white hover:bg-slate-400",
}

export function TriageBadge({
  level,
  withLabel = false,
}: {
  level: string | null
  withLabel?: boolean
}) {
  if (!level) {
    return (
      <Badge variant="outline" className="text-[10px] font-normal">
        untriaged
      </Badge>
    )
  }
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap",
        TRIAGE_TONE[level] ?? "bg-muted"
      )}
    >
      {TRIAGE_SHORT[level as keyof typeof TRIAGE_SHORT] ?? level}
      {withLabel ? ` · ${level.replace(/_/g, " ").toLowerCase()}` : ""}
    </span>
  )
}

export function ErStatusBadge({ status }: { status: string }) {
  const tone: Record<string, string> = {
    WAITING: "border-amber-500/50 text-amber-700 dark:text-amber-400",
    TRIAGED: "border-blue-500/50 text-blue-700 dark:text-blue-400",
    IN_TREATMENT: "border-violet-500/50 text-violet-700 dark:text-violet-400",
    OBSERVATION: "border-sky-500/50 text-sky-700 dark:text-sky-400",
    DISPOSED: "border-muted-foreground/40 text-muted-foreground",
    LEFT_WITHOUT_BEING_SEEN: "border-destructive/50 text-destructive",
  }
  return (
    <Badge variant="outline" className={cn("text-[10px] font-normal", tone[status])}>
      {ER_STATUS_LABELS[status as keyof typeof ER_STATUS_LABELS] ?? status}
    </Badge>
  )
}

export function DispositionBadge({ disposition }: { disposition: string }) {
  const variant: Variant =
    disposition === "DECEASED"
      ? "destructive"
      : disposition === "ADMITTED"
        ? "secondary"
        : "outline"
  return (
    <Badge variant={variant} className="text-[10px] font-normal">
      {ER_DISPOSITION_LABELS[disposition as keyof typeof ER_DISPOSITION_LABELS] ?? disposition}
    </Badge>
  )
}

const SURGERY_TONE: Record<string, { variant: Variant; className?: string }> = {
  REQUESTED: { variant: "outline" },
  SCHEDULED: {
    variant: "secondary",
    className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  },
  IN_PROGRESS: {
    variant: "secondary",
    className: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
  },
  COMPLETED: {
    variant: "secondary",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  },
  CANCELLED: { variant: "outline", className: "text-muted-foreground line-through" },
}

export function SurgeryStatusBadge({ status }: { status: string }) {
  const config = SURGERY_TONE[status] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn("text-[10px] font-normal whitespace-nowrap", config.className)}
    >
      {status.replace(/_/g, " ").toLowerCase()}
    </Badge>
  )
}

export function UrgencyBadge({ urgency }: { urgency: string }) {
  if (urgency === "ELECTIVE") {
    return (
      <Badge variant="outline" className="text-[10px] font-normal">
        elective
      </Badge>
    )
  }
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold",
        urgency === "EMERGENCY" ? "bg-red-600 text-white" : "bg-amber-400 text-amber-950"
      )}
    >
      {urgency.toLowerCase()}
    </span>
  )
}

export function EwsBadge({
  score,
  band,
}: {
  score: number | null
  band?: "low" | "low-medium" | "medium" | "high" | null
}) {
  if (score === null) {
    return (
      <Badge variant="outline" className="text-[10px] font-normal">
        no score
      </Badge>
    )
  }
  const tone =
    band === "high"
      ? "bg-red-600 text-white"
      : band === "medium"
        ? "bg-orange-500 text-white"
        : band === "low-medium"
          ? "bg-amber-400 text-amber-950"
          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
  return (
    <span className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold", tone)}>
      EWS {score}
    </span>
  )
}

export function CareLevelBadge({ level }: { level: string }) {
  return (
    <Badge variant="secondary" className="text-[10px] font-normal">
      {level}
    </Badge>
  )
}

export function MarStatusBadge({ status }: { status: string }) {
  const tone: Record<string, { variant: Variant; className?: string }> = {
    DUE: { variant: "outline", className: "border-amber-500/50 text-amber-700 dark:text-amber-400" },
    GIVEN: { variant: "secondary", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
    HELD: { variant: "outline", className: "border-orange-500/50 text-orange-700 dark:text-orange-400" },
    REFUSED: { variant: "outline", className: "border-destructive/50 text-destructive" },
    MISSED: { variant: "destructive" },
    CANCELLED: { variant: "outline", className: "text-muted-foreground" },
  }
  const config = tone[status] ?? { variant: "outline" as Variant }
  return (
    <Badge variant={config.variant} className={cn("text-[10px] font-normal", config.className)}>
      {status.toLowerCase()}
    </Badge>
  )
}

export function ShiftBadge({ shift }: { shift: string }) {
  return (
    <Badge variant="outline" className="text-[10px] font-normal">
      {shift.toLowerCase()}
    </Badge>
  )
}

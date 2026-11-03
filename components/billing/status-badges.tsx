import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import {
  CHARGE_SOURCE_LABELS,
  CLAIM_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/validation/billing"

type Variant = "default" | "secondary" | "outline" | "destructive"

const INVOICE_STYLES: Record<string, { variant: Variant; className?: string }> = {
  DRAFT: { variant: "outline" },
  ISSUED: {
    variant: "secondary",
    className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  },
  PARTIALLY_PAID: {
    variant: "secondary",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  PAID: {
    variant: "secondary",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  },
  CANCELLED: { variant: "outline", className: "text-muted-foreground line-through" },
}

export function InvoiceStatusBadge({ status }: { status: string }) {
  const config = INVOICE_STYLES[status] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn("text-[10px] font-normal whitespace-nowrap", config.className)}
    >
      {status.replace(/_/g, " ").toLowerCase()}
    </Badge>
  )
}

const CLAIM_STYLES: Record<string, { variant: Variant; className?: string }> = {
  DRAFT: { variant: "outline" },
  PRE_AUTH_PENDING: {
    variant: "secondary",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  PRE_AUTH_APPROVED: {
    variant: "secondary",
    className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  },
  SUBMITTED: {
    variant: "secondary",
    className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  },
  UNDER_REVIEW: {
    variant: "secondary",
    className: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
  },
  APPROVED: {
    variant: "secondary",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  },
  PARTIALLY_APPROVED: {
    variant: "secondary",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  REJECTED: { variant: "destructive" },
  SETTLED: {
    variant: "secondary",
    className: "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400",
  },
}

export function ClaimStatusBadge({ status }: { status: string }) {
  const config = CLAIM_STYLES[status] ?? { variant: "outline" as Variant }
  return (
    <Badge
      variant={config.variant}
      className={cn("text-[10px] font-normal whitespace-nowrap", config.className)}
    >
      {CLAIM_STATUS_LABELS[status as keyof typeof CLAIM_STATUS_LABELS] ?? status}
    </Badge>
  )
}

export function RefundStatusBadge({ status }: { status: string }) {
  const variant: Variant =
    status === "PROCESSED" ? "secondary" : status === "REJECTED" ? "destructive" : "outline"
  return (
    <Badge variant={variant} className="text-[10px] font-normal">
      {status.toLowerCase()}
    </Badge>
  )
}

export function ChargeSourceBadge({ source }: { source: string }) {
  const tone: Record<string, string> = {
    LAB: "text-sky-700 dark:text-sky-400",
    RADIOLOGY: "text-violet-700 dark:text-violet-400",
    PHARMACY: "text-emerald-700 dark:text-emerald-400",
    BED: "text-amber-700 dark:text-amber-400",
    CONSULTATION: "text-blue-700 dark:text-blue-400",
    BLOOD: "text-rose-700 dark:text-rose-400",
    PACKAGE: "text-fuchsia-700 dark:text-fuchsia-400",
  }
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium",
        "bg-muted",
        tone[source] ?? "text-muted-foreground"
      )}
    >
      {CHARGE_SOURCE_LABELS[source as keyof typeof CHARGE_SOURCE_LABELS] ?? source}
    </span>
  )
}

export function PaymentMethodTag({ method }: { method: string }) {
  return (
    <span className="bg-muted inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium">
      {PAYMENT_METHOD_LABELS[method as keyof typeof PAYMENT_METHOD_LABELS] ?? method}
    </span>
  )
}

export function AgeingTag({ bucket }: { bucket: string }) {
  if (bucket === "current") return null
  const tone =
    bucket === "90+"
      ? "border-destructive/50 text-destructive"
      : bucket === "61-90"
        ? "border-amber-500/50 text-amber-700 dark:text-amber-400"
        : "border-muted-foreground/40 text-muted-foreground"
  return (
    <Badge variant="outline" className={cn("text-[10px] font-normal", tone)}>
      overdue {bucket}d
    </Badge>
  )
}

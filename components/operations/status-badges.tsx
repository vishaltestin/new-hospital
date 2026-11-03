import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

type Tone = "neutral" | "info" | "success" | "warning" | "danger"

const TONE_CLASS: Record<Tone, string> = {
  neutral: "border-border bg-muted text-muted-foreground",
  info: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  warning: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  danger: "border-destructive/30 bg-destructive/10 text-destructive",
}

function Pill({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode
  tone?: Tone
  className?: string
}) {
  return (
    <Badge variant="outline" className={cn("font-medium", TONE_CLASS[tone], className)}>
      {children}
    </Badge>
  )
}

const GOODS_RECEIPT: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  POSTED: { label: "Posted", tone: "success" },
  REVERSED: { label: "Reversed", tone: "danger" },
}

const REQUISITION: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  SUBMITTED: { label: "Awaiting approval", tone: "warning" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
  ORDERED: { label: "Ordered", tone: "info" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
}

const PURCHASE_ORDER: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  PENDING_APPROVAL: { label: "Awaiting approval", tone: "warning" },
  APPROVED: { label: "Approved", tone: "info" },
  PARTIALLY_RECEIVED: { label: "Partly received", tone: "warning" },
  RECEIVED: { label: "Received", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
}

const HOUSEKEEPING: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: "Unassigned", tone: "warning" },
  IN_PROGRESS: { label: "In progress", tone: "info" },
  DONE: { label: "Done — awaiting check", tone: "warning" },
  VERIFIED: { label: "Verified", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
}

const MAINTENANCE: Record<string, { label: string; tone: Tone }> = {
  REPORTED: { label: "Reported", tone: "warning" },
  TRIAGED: { label: "Triaged", tone: "info" },
  IN_PROGRESS: { label: "In progress", tone: "info" },
  ON_HOLD: { label: "On hold", tone: "warning" },
  RESOLVED: { label: "Resolved", tone: "success" },
  CLOSED: { label: "Closed", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
}

const ASSET: Record<string, { label: string; tone: Tone }> = {
  IN_SERVICE: { label: "In service", tone: "success" },
  UNDER_MAINTENANCE: { label: "Under maintenance", tone: "warning" },
  OUT_OF_SERVICE: { label: "Out of service", tone: "danger" },
  RETIRED: { label: "Retired", tone: "neutral" },
}

const TRIP: Record<string, { label: string; tone: Tone }> = {
  REQUESTED: { label: "Requested", tone: "warning" },
  DISPATCHED: { label: "En route", tone: "info" },
  AT_SCENE: { label: "At scene", tone: "info" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
}

const VEHICLE: Record<string, { label: string; tone: Tone }> = {
  AVAILABLE: { label: "Available", tone: "success" },
  ON_TRIP: { label: "On trip", tone: "info" },
  MAINTENANCE: { label: "In workshop", tone: "warning" },
  OFF_ROAD: { label: "Off road", tone: "danger" },
}

const PRIORITY: Record<string, { label: string; tone: Tone }> = {
  LOW: { label: "Low", tone: "neutral" },
  NORMAL: { label: "Normal", tone: "info" },
  HIGH: { label: "High", tone: "warning" },
  URGENT: { label: "Urgent", tone: "danger" },
}

function fromMap(map: Record<string, { label: string; tone: Tone }>, value: string) {
  return map[value] ?? { label: value.toLowerCase().replace(/_/g, " "), tone: "neutral" as Tone }
}

export const ReceiptStatusBadge = ({ value }: { value: string }) => {
  const { label, tone } = fromMap(GOODS_RECEIPT, value)
  return <Pill tone={tone}>{label}</Pill>
}

export const RequisitionStatusBadge = ({ value }: { value: string }) => {
  const { label, tone } = fromMap(REQUISITION, value)
  return <Pill tone={tone}>{label}</Pill>
}

export const PurchaseOrderStatusBadge = ({ value }: { value: string }) => {
  const { label, tone } = fromMap(PURCHASE_ORDER, value)
  return <Pill tone={tone}>{label}</Pill>
}

export const HousekeepingStatusBadge = ({ value }: { value: string }) => {
  const { label, tone } = fromMap(HOUSEKEEPING, value)
  return <Pill tone={tone}>{label}</Pill>
}

export const MaintenanceStatusBadge = ({ value }: { value: string }) => {
  const { label, tone } = fromMap(MAINTENANCE, value)
  return <Pill tone={tone}>{label}</Pill>
}

export const AssetStatusBadge = ({ value }: { value: string }) => {
  const { label, tone } = fromMap(ASSET, value)
  return <Pill tone={tone}>{label}</Pill>
}

export const TripStatusBadge = ({ value }: { value: string }) => {
  const { label, tone } = fromMap(TRIP, value)
  return <Pill tone={tone}>{label}</Pill>
}

export const VehicleStatusBadge = ({ value }: { value: string }) => {
  const { label, tone } = fromMap(VEHICLE, value)
  return <Pill tone={tone}>{label}</Pill>
}

export const PriorityBadge = ({ value }: { value: string }) => {
  const { label, tone } = fromMap(PRIORITY, value)
  return <Pill tone={tone}>{label}</Pill>
}

export function OverduePill({ overdue }: { overdue: boolean }) {
  if (!overdue) return null
  return <Pill tone="danger">past due</Pill>
}

export function BelowReorderPill({ below }: { below: boolean }) {
  if (!below) return null
  return <Pill tone="warning">at reorder level</Pill>
}

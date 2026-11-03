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

const EMPLOYEE: Record<string, { label: string; tone: Tone }> = {
  ACTIVE: { label: "Active", tone: "success" },
  ON_LEAVE: { label: "On leave", tone: "warning" },
  SUSPENDED: { label: "Suspended", tone: "danger" },
  RESIGNED: { label: "Resigned", tone: "neutral" },
  TERMINATED: { label: "Terminated", tone: "danger" },
}

export function EmployeeStatusBadge({ status }: { status: string }) {
  const meta = EMPLOYEE[status] ?? { label: status, tone: "neutral" as Tone }
  return <Pill tone={meta.tone}>{meta.label}</Pill>
}

export function EmploymentTypeBadge({ type }: { type: string }) {
  const label = type.charAt(0) + type.slice(1).toLowerCase().replace("_", " ")
  const tone: Tone =
    type === "PERMANENT" ? "info" : type === "CONTRACT" ? "warning" : "neutral"
  return <Pill tone={tone}>{label}</Pill>
}

const ATTENDANCE: Record<string, { label: string; tone: Tone }> = {
  PRESENT: { label: "Present", tone: "success" },
  ABSENT: { label: "Absent", tone: "danger" },
  LEAVE: { label: "Leave", tone: "info" },
  HALF_DAY: { label: "Half day", tone: "warning" },
  WEEK_OFF: { label: "Weekly off", tone: "neutral" },
  HOLIDAY: { label: "Holiday", tone: "neutral" },
  ON_DUTY: { label: "On duty", tone: "info" },
}

export function AttendanceBadge({ status }: { status: string | null | undefined }) {
  if (!status) return <Pill tone="neutral">Not marked</Pill>
  const meta = ATTENDANCE[status] ?? { label: status, tone: "neutral" as Tone }
  return <Pill tone={meta.tone}>{meta.label}</Pill>
}

const LEAVE: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: "Awaiting decision", tone: "warning" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
  CANCELLED: { label: "Withdrawn", tone: "neutral" },
}

export function LeaveStatusBadge({ status }: { status: string }) {
  const meta = LEAVE[status] ?? { label: status, tone: "neutral" as Tone }
  return <Pill tone={meta.tone}>{meta.label}</Pill>
}

const PAYROLL_RUN: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  COMPUTED: { label: "Computed", tone: "warning" },
  APPROVED: { label: "Approved", tone: "info" },
  PAID: { label: "Paid", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
}

export function PayrollStatusBadge({ status }: { status: string }) {
  const meta = PAYROLL_RUN[status] ?? { label: status, tone: "neutral" as Tone }
  return <Pill tone={meta.tone}>{meta.label}</Pill>
}

const PAYSLIP: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "warning" },
  FINALIZED: { label: "Finalised", tone: "info" },
  PAID: { label: "Paid", tone: "success" },
}

export function PayslipStatusBadge({ status }: { status: string }) {
  const meta = PAYSLIP[status] ?? { label: status, tone: "neutral" as Tone }
  return <Pill tone={meta.tone}>{meta.label}</Pill>
}

export function LopPill({ days }: { days: number }) {
  if (days <= 0) return null
  return (
    <Pill tone="danger">
      {days} LOP day{days === 1 ? "" : "s"}
    </Pill>
  )
}

export function UnpaidLeavePill() {
  return <Pill tone="warning">Unpaid</Pill>
}

export function NightShiftPill() {
  return <Pill tone="info">Night</Pill>
}

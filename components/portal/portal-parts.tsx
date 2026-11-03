import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

/** Shown when a login exists but is not yet tied to a patient record. */
export function NoPortalRecord() {
  return (
    <Card>
      <CardContent className="py-16 text-center">
        <p className="text-sm font-medium">This login is not linked to a patient record yet.</p>
        <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
          Reception can link your account to your UHID. Until then there is nothing to show here —
          and nothing of anyone else&apos;s either.
        </p>
      </CardContent>
    </Card>
  )
}

const STATUS_TONE: Record<string, string> = {
  BOOKED: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  CHECKED_IN: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  IN_CONSULTATION: "bg-violet-500/10 text-violet-700 dark:text-violet-400",
  COMPLETED: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  CANCELLED: "bg-rose-500/10 text-rose-700 dark:text-rose-400",
  NO_SHOW: "bg-muted text-muted-foreground",
  PAID: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  ISSUED: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  PARTIALLY_PAID: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  DRAFT: "bg-muted text-muted-foreground",
}

export function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium " +
        (STATUS_TONE[status] ?? "bg-muted text-muted-foreground")
      }
    >
      {status.replace(/_/g, " ").toLowerCase()}
    </span>
  )
}

const FLAG_TONE: Record<string, string> = {
  NORMAL: "text-emerald-600 dark:text-emerald-400",
  LOW: "text-amber-600 dark:text-amber-400",
  HIGH: "text-amber-600 dark:text-amber-400",
  CRITICAL_LOW: "text-rose-600 dark:text-rose-400",
  CRITICAL_HIGH: "text-rose-600 dark:text-rose-400",
}

export function FlagHint({ flag }: { flag: string | null }) {
  if (!flag) return null
  if (flag === "NORMAL") return <Badge variant="outline" className="h-4 px-1 text-[10px]">normal</Badge>
  return (
    <span className={"text-[10px] font-medium uppercase " + (FLAG_TONE[flag] ?? "")}>
      {flag.replace(/_/g, " ")}
    </span>
  )
}

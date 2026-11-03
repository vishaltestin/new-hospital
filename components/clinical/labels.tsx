import { Badge } from "@/components/ui/badge"

export const PATIENT_STATUS_VARIANT: Record<
  string,
  "default" | "secondary" | "outline" | "destructive"
> = {
  ACTIVE: "default",
  INACTIVE: "secondary",
  DECEASED: "destructive",
  MERGED: "outline",
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      variant={PATIENT_STATUS_VARIANT[status] ?? "outline"}
      className="text-[10px] font-normal capitalize"
    >
      {status.toLowerCase()}
    </Badge>
  )
}

export const USER_STATUS_VARIANT: Record<
  string,
  "default" | "secondary" | "outline" | "destructive"
> = {
  ACTIVE: "default",
  INVITED: "outline",
  SUSPENDED: "destructive",
  INACTIVE: "secondary",
}

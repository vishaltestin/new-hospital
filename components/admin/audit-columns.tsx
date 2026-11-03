"use client"

import type { ColumnDef } from "@tanstack/react-table"
import { ShieldAlert } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { formatDateTime, initials } from "@/lib/format"

export interface AuditRow {
  id: string
  action: string
  entity: string
  entityId: string | null
  summary: string | null
  actorName: string | null
  actorEmail: string | null
  actorRoles: string | null
  ipAddress: string | null
  isPhiAccess: boolean
  createdAt: Date
  actor: { id: string; name: string; image: string | null } | null
}

const ACTION_VARIANT: Record<
  string,
  "default" | "secondary" | "outline" | "destructive"
> = {
  CREATE: "default",
  UPDATE: "secondary",
  DELETE: "destructive",
  READ: "outline",
  LOGIN: "secondary",
  LOGOUT: "outline",
  LOGIN_FAILED: "destructive",
  PERMISSION_DENIED: "destructive",
  PASSWORD_CHANGE: "secondary",
  EXPORT: "outline",
}

export const auditColumns: ColumnDef<AuditRow, unknown>[] = [
  {
    id: "when",
    header: "When",
    cell: ({ row }) => (
      <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
        {formatDateTime(row.original.createdAt)}
      </span>
    ),
  },
  {
    id: "actor",
    header: "Actor",
    cell: ({ row }) => (
      <div className="flex items-center gap-2">
        <Avatar className="size-7">
          <AvatarFallback className="text-[9px]">
            {initials(row.original.actorName ?? row.original.actorEmail ?? "?")}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium">
            {row.original.actorName ?? row.original.actorEmail ?? "System"}
          </p>
          <p className="truncate text-[10px] text-muted-foreground">
            {row.original.actorRoles ?? "—"}
          </p>
        </div>
      </div>
    ),
  },
  {
    id: "action",
    header: "Action",
    cell: ({ row }) => (
      <div className="flex items-center gap-1.5">
        <Badge
          variant={ACTION_VARIANT[row.original.action] ?? "outline"}
          className="text-[10px] font-normal"
        >
          {row.original.action.replace(/_/g, " ").toLowerCase()}
        </Badge>
        {row.original.isPhiAccess ? (
          <Badge variant="outline" className="gap-0.5 text-[9px] font-normal">
            <ShieldAlert className="size-2.5" /> PHI
          </Badge>
        ) : null}
      </div>
    ),
  },
  {
    id: "entity",
    header: "Record",
    cell: ({ row }) => (
      <div className="min-w-0">
        <p className="truncate text-xs font-medium">{row.original.entity}</p>
        <p className="truncate font-mono text-[10px] text-muted-foreground">
          {row.original.entityId ?? "—"}
        </p>
      </div>
    ),
  },
  {
    accessorKey: "summary",
    header: "Summary",
    cell: ({ row }) => (
      <p className="max-w-xs truncate text-xs">{row.original.summary ?? "—"}</p>
    ),
  },
  {
    accessorKey: "ipAddress",
    header: "Source",
    cell: ({ row }) => (
      <span className="font-mono text-[10px] text-muted-foreground">
        {row.original.ipAddress ?? "internal"}
      </span>
    ),
  },
]

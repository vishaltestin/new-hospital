"use client"

import type { ColumnDef } from "@tanstack/react-table"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { USER_STATUS_VARIANT } from "@/components/clinical/labels"
import { formatRelative, initials } from "@/lib/format"

export interface UserRow {
  id: string
  name: string
  email: string
  phone: string | null
  employeeCode: string | null
  designation: string | null
  speciality?: string | null
  status: "INVITED" | "ACTIVE" | "SUSPENDED" | "INACTIVE"
  lastLoginAt: Date | null
  createdAt: Date
  twoFactorEnabled?: boolean
  department: { id: string; name: string } | null
  roles: {
    scope?: "ALL" | "DEPARTMENT" | "OWN"
    departmentId?: string | null
    role: { id: string; name: string; slug: string; color: string }
  }[]
}

export const userColumns: ColumnDef<UserRow, unknown>[] = [
  {
    id: "user",
    header: "User",
    cell: ({ row }) => (
      <div className="flex items-center gap-2.5">
        <Avatar className="size-8">
          <AvatarFallback className="text-[10px]">
            {initials(row.original.name)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{row.original.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {row.original.email}
          </p>
        </div>
      </div>
    ),
  },
  {
    id: "designation",
    header: "Role & department",
    cell: ({ row }) => (
      <div className="space-y-1">
        <div className="flex flex-wrap gap-1">
          {row.original.roles.length === 0 ? (
            <span className="text-xs text-muted-foreground">No role</span>
          ) : (
            row.original.roles.slice(0, 2).map((assignment) => (
              <Badge
                key={assignment.role.id}
                variant="secondary"
                className="text-[10px] font-normal"
              >
                {assignment.role.name}
              </Badge>
            ))
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {row.original.designation ?? "—"}
          {row.original.department ? ` · ${row.original.department.name}` : ""}
        </p>
      </div>
    ),
  },
  {
    accessorKey: "employeeCode",
    header: "Employee",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">
        {row.original.employeeCode ?? "—"}
      </span>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => (
      <div className="flex flex-wrap items-center gap-1">
        <Badge
          variant={USER_STATUS_VARIANT[row.original.status] ?? "outline"}
          className="text-[10px] font-normal capitalize"
        >
          {row.original.status.toLowerCase()}
        </Badge>
        {row.original.twoFactorEnabled ? (
          <Badge variant="outline" className="text-[10px] font-normal" title="Two-factor sign-in is on">
            2FA
          </Badge>
        ) : null}
      </div>
    ),
  },
  {
    id: "lastLogin",
    header: "Last sign-in",
    cell: ({ row }) => (
      <span className="text-xs text-muted-foreground">
        {row.original.lastLoginAt
          ? formatRelative(row.original.lastLoginAt)
          : "Never"}
      </span>
    ),
  },
]

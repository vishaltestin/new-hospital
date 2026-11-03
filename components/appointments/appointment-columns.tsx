"use client"

import Link from "next/link"
import type { ColumnDef } from "@tanstack/react-table"
import { ArrowRight, MoreHorizontal } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  AppointmentStatusBadge,
  TokenStatusBadge,
} from "@/components/clinical/status-badges"
import { formatDateTime } from "@/lib/format"
import { APPOINTMENT_TYPE_LABELS } from "@/lib/validation/appointment"

export interface AppointmentRow {
  id: string
  appointmentNo: string
  scheduledStart: Date
  scheduledEnd: Date
  type: keyof typeof APPOINTMENT_TYPE_LABELS
  status: string
  source: string
  reason: string | null
  fee: unknown
  room: string | null
  patient: {
    id: string
    mrn: string
    firstName: string
    lastName: string
    phone: string | null
  }
  doctorProfile: {
    id: string
    speciality: string | null
    user: { id: string; name: string }
    department: { name: string } | null
  }
  opdToken: { tokenNo: number; status: string } | null
}

export const appointmentColumns: ColumnDef<AppointmentRow, unknown>[] = [
  {
    id: "time",
    header: "Time",
    cell: ({ row }) => (
      <div className="tabular-nums">
        <p className="text-sm font-medium">
          {new Intl.DateTimeFormat("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
            timeZone: "Asia/Kolkata",
          }).format(row.original.scheduledStart)}
        </p>
        <p className="text-[10px] text-muted-foreground">
          {row.original.room ?? "—"}
        </p>
      </div>
    ),
  },
  {
    id: "patient",
    header: "Patient",
    cell: ({ row }) => (
      <div className="min-w-0">
        <Link
          href={`/patients/${row.original.patient.id}`}
          className="block truncate text-sm font-medium hover:underline"
        >
          {row.original.patient.firstName} {row.original.patient.lastName}
        </Link>
        <p className="font-mono text-[11px] text-muted-foreground">
          {row.original.patient.mrn}
          {row.original.patient.phone ? ` · ${row.original.patient.phone}` : ""}
        </p>
      </div>
    ),
  },
  {
    id: "doctor",
    header: "Doctor",
    cell: ({ row }) => (
      <div className="min-w-0">
        <p className="truncate text-sm">
          {row.original.doctorProfile.user.name}
        </p>
        <p className="truncate text-[11px] text-muted-foreground">
          {row.original.doctorProfile.department?.name ??
            row.original.doctorProfile.speciality ??
            "—"}
        </p>
      </div>
    ),
  },
  {
    id: "type",
    header: "Visit",
    cell: ({ row }) => (
      <div className="space-y-0.5">
        <p className="text-xs">{APPOINTMENT_TYPE_LABELS[row.original.type]}</p>
        {row.original.opdToken ? (
          <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
            token {row.original.opdToken.tokenNo}
            <TokenStatusBadge status={row.original.opdToken.status} />
          </p>
        ) : (
          <p className="text-[10px] text-muted-foreground">
            {row.original.source.replace(/_/g, " ").toLowerCase()}
          </p>
        )}
      </div>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <AppointmentStatusBadge status={row.original.status} />,
  },
  {
    id: "actions",
    header: "",
    cell: ({ row }) => (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Appointment actions"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href={`/appointments/${row.original.id}`}>
              <ArrowRight /> Open visit
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={`/patients/${row.original.patient.id}`}>
              Patient record
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
  },
]

export function AppointmentTimeCell({ date }: { date: Date }) {
  return <span>{formatDateTime(date)}</span>
}

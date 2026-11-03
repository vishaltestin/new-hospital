"use client"

import Link from "next/link"
import type { ColumnDef } from "@tanstack/react-table"
import { ArrowUpDown, MoreHorizontal, Eye } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { StatusBadge } from "@/components/clinical/labels"
import { calculateAge, formatDate, initials } from "@/lib/format"
import { BLOOD_GROUP_LABELS, GENDER_LABELS } from "@/lib/validation/patient"

export interface PatientRow {
  id: string
  mrn: string
  firstName: string
  lastName: string
  dateOfBirth: Date | null
  gender: keyof typeof GENDER_LABELS
  bloodGroup: keyof typeof BLOOD_GROUP_LABELS
  phone: string | null
  email: string | null
  status: "ACTIVE" | "INACTIVE" | "DECEASED" | "MERGED"
  registeredAt: Date
  tags: string | null
}

function SortHeader({
  label,
  column,
}: {
  label: string
  column: "firstName" | "registeredAt" | "mrn"
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-2 h-7 px-2"
      onClick={() => {
        const url = new URL(window.location.href)
        const current = url.searchParams.get("sort")
        const dir = url.searchParams.get("dir") ?? "desc"
        url.searchParams.set("sort", column)
        url.searchParams.set(
          "dir",
          current === column && dir === "desc" ? "asc" : "desc"
        )
        window.location.href = url.toString()
      }}
    >
      {label}
      <ArrowUpDown className="opacity-50" />
    </Button>
  )
}

export const patientColumns: ColumnDef<PatientRow, unknown>[] = [
  {
    id: "patient",
    accessorFn: (row) => `${row.firstName} ${row.lastName}`,
    header: () => <SortHeader label="Patient" column="firstName" />,
    cell: ({ row }) => {
      const patient = row.original
      return (
        <div className="flex items-center gap-2.5">
          <Avatar className="size-8">
            <AvatarFallback className="text-[10px]">
              {initials(`${patient.firstName} ${patient.lastName}`)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <Link
              href={`/patients/${patient.id}`}
              className="block truncate text-sm font-medium hover:text-primary hover:underline"
            >
              {patient.firstName} {patient.lastName}
            </Link>
            <p className="font-mono text-[11px] text-muted-foreground">
              {patient.mrn}
            </p>
          </div>
        </div>
      )
    },
  },
  {
    id: "demographics",
    header: "Age / Gender",
    cell: ({ row }) => {
      const patient = row.original
      const age = calculateAge(patient.dateOfBirth)
      return (
        <div className="text-sm">
          <span className="tabular-nums">
            {age !== null ? `${age} yrs` : "—"}
          </span>
          <span className="text-muted-foreground">
            {" "}
            · {GENDER_LABELS[patient.gender]}
          </span>
        </div>
      )
    },
  },
  {
    accessorKey: "bloodGroup",
    header: "Blood",
    cell: ({ row }) => (
      <span className="text-sm tabular-nums">
        {BLOOD_GROUP_LABELS[row.original.bloodGroup]}
      </span>
    ),
  },
  {
    accessorKey: "phone",
    header: "Contact",
    cell: ({ row }) => (
      <div className="text-sm">
        <p className="tabular-nums">{row.original.phone ?? "—"}</p>
        {row.original.email ? (
          <p className="truncate text-xs text-muted-foreground">
            {row.original.email}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    id: "registeredAt",
    header: () => <SortHeader label="Registered" column="registeredAt" />,
    cell: ({ row }) => (
      <span className="text-xs text-muted-foreground tabular-nums">
        {formatDate(row.original.registeredAt)}
      </span>
    ),
  },
  {
    id: "actions",
    header: "",
    cell: ({ row }) => (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Patient actions">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href={`/patients/${row.original.id}`}>
              <Eye /> Open record
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
  },
]

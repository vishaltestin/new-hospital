"use client"

import { useMemo } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { DataTable } from "@/components/data-table"
import { userColumns, type UserRow } from "@/components/admin/user-columns"
import {
  UserRowActions,
  type UserActionOptions,
} from "@/components/admin/user-actions"

export function UsersTable({
  rows,
  total,
  page,
  pageSize,
  pageCount,
  filterSlot,
  options,
}: {
  rows: UserRow[]
  total: number
  page: number
  pageSize: number
  pageCount: number
  filterSlot?: React.ReactNode
  options: UserActionOptions
}) {
  const columns = useMemo<ColumnDef<UserRow, unknown>[]>(
    () => [
      ...userColumns,
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <div className="flex justify-end">
            <UserRowActions user={row.original} options={options} />
          </div>
        ),
      },
    ],
    [options]
  )

  return (
    <DataTable<UserRow>
      columns={columns}
      data={rows}
      total={total}
      page={page}
      pageSize={pageSize}
      pageCount={pageCount}
      searchPlaceholder="Search by name, email or employee code…"
      filterSlot={filterSlot}
    />
  )
}

"use client"

import { useCallback, useEffect, useState, useTransition } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type Column,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table"
import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  Search,
  SlidersHorizontal,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"

export interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[]
  data: TData[]
  /** Total rows across all pages (server count). */
  total: number
  page: number
  pageSize: number
  pageCount: number
  searchPlaceholder?: string
  filterSlot?: React.ReactNode
  emptyState?: React.ReactNode
  /** Server-side sort column (must be allow-listed on the server). */
  sortable?: boolean
}

function columnLabel<TData>(column: Column<TData, unknown>) {
  const meta = column.columnDef.meta as { label?: string } | undefined
  if (meta?.label) return meta.label
  const header = column.columnDef.header
  if (typeof header === "string" && header.trim()) return header
  const spaced = column.id
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase()
}

/**
 * Server-driven table: search, sort and pagination are serialised into the URL
 * so views are shareable and the browser back button behaves.
 */
export function DataTable<TData>({
  columns,
  data,
  total,
  page,
  pageSize,
  pageCount,
  searchPlaceholder = "Search…",
  filterSlot,
  emptyState,
  sortable = true,
}: DataTableProps<TData>) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({})

  const currentQuery = searchParams.get("q") ?? ""
  const [searchValue, setSearchValue] = useState(currentQuery)

  useEffect(() => {
    setSearchValue(currentQuery)
  }, [currentQuery])

  const pushParams = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString())
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === "") params.delete(key)
        else params.set(key, value)
      }
      // Any filter change resets pagination.
      if (!("page" in updates)) params.delete("page")

      startTransition(() => {
        router.replace(`${pathname}?${params.toString()}`, { scroll: false })
      })
    },
    [pathname, router, searchParams]
  )

  // Debounced search.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchValue !== currentQuery) {
        pushParams({ q: searchValue || null })
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [searchValue, currentQuery, pushParams])

  const sorting: SortingState = sortable
    ? ([
        {
          id: searchParams.get("sort") ?? "",
          desc: (searchParams.get("dir") ?? "desc") === "desc",
        },
      ].filter((entry) => entry.id) as SortingState)
    : []

  // TanStack Table returns non-memoisable callbacks; the React Compiler skips
  // this component by design. State lives in the URL, so nothing goes stale.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    pageCount,
    state: { sorting, columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    onSortingChange: (updater) => {
      if (!sortable) return
      const next = typeof updater === "function" ? updater(sorting) : updater
      const first = next[0]
      if (!first) {
        pushParams({ sort: null, dir: null })
        return
      }
      pushParams({ sort: first.id, dir: first.desc ? "desc" : "asc" })
    },
  })

  const hideable = table
    .getAllLeafColumns()
    .filter(
      (column) =>
        column.getCanHide() &&
        column.id !== "actions" &&
        !(
          typeof column.columnDef.header === "string" &&
          !column.columnDef.header.trim()
        )
    )
  const hiddenCount = hideable.filter((column) => !column.getIsVisible()).length

  const firstRow = total === 0 ? 0 : (page - 1) * pageSize + 1
  const lastRow = Math.min(page * pageSize, total)

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label="Search"
            className="h-8 pl-8"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filterSlot}
          {hideable.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-8">
                  <Columns3 />
                  Columns
                  {hiddenCount > 0 ? (
                    <span className="rounded bg-muted px-1 text-[11px] text-muted-foreground tabular-nums">
                      {hideable.length - hiddenCount}/{hideable.length}
                    </span>
                  ) : null}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  Show columns
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {hideable.map((column) => (
                  <DropdownMenuCheckboxItem
                    key={column.id}
                    checked={column.getIsVisible()}
                    disabled={
                      column.getIsVisible() &&
                      hideable.length - hiddenCount <= 1
                    }
                    onCheckedChange={(value) =>
                      column.toggleVisibility(Boolean(value))
                    }
                    onSelect={(event) => event.preventDefault()}
                  >
                    {columnLabel(column)}
                  </DropdownMenuCheckboxItem>
                ))}
                {hiddenCount > 0 ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuCheckboxItem
                      checked={false}
                      onCheckedChange={() => setColumnVisibility({})}
                    >
                      Show all
                    </DropdownMenuCheckboxItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      <div
        className={cn(
          "overflow-hidden rounded-lg border transition-opacity",
          isPending && "opacity-60"
        )}
      >
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id} className="h-9">
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={table.getVisibleLeafColumns().length}
                  className="h-40 text-center"
                >
                  <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
                    <SlidersHorizontal className="size-5 opacity-50" />
                    {emptyState ?? "No records found."}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() ? "selected" : undefined}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className="py-2">
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
        <p className="text-xs text-muted-foreground">
          {total === 0
            ? "No results"
            : `Showing ${firstRow}–${lastRow} of ${total}`}
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || isPending}
            onClick={() => pushParams({ page: String(page - 1) })}
          >
            <ChevronLeft /> Previous
          </Button>
          <span className="px-1 text-xs text-muted-foreground tabular-nums">
            Page {page} of {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pageCount || isPending}
            onClick={() => pushParams({ page: String(page + 1) })}
          >
            Next <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  )
}

/**
 * Select bound to a URL search param — used for status/role/gender filters.
 */
export function TableFilter({
  param,
  label,
  options,
  value,
}: {
  param: string
  label: string
  options: { value: string; label: string }[]
  value: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  return (
    <Select
      value={value || "ALL"}
      onValueChange={(next) => {
        const params = new URLSearchParams(searchParams.toString())
        if (next === "ALL") params.delete(param)
        else params.set(param, next)
        params.delete("page")
        router.replace(`${pathname}?${params.toString()}`, { scroll: false })
      }}
    >
      <SelectTrigger size="sm" className="w-[150px]">
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="ALL">{label}: All</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

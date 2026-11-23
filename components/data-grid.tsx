"use client"

import { useMemo, useState } from "react"
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table"
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Inbox,
  Search,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"

/**
 * DataGrid — the one table component for in-memory lists.
 *
 * Built on TanStack Table (sorting, global search, pagination). Pages — usually
 * server components — describe columns as plain data and hand over rows whose
 * cells are already-rendered nodes, plus primitive `values` used for sorting and
 * searching. That keeps queries and formatting on the server while every table
 * in the product shares one interaction model and one look.
 *
 * Server-paginated lists (patients, appointments, audit, users) use
 * `components/data-table.tsx`, which keeps state in the URL.
 */

export type GridValue = string | number | boolean | null | undefined

export interface GridColumn {
  id: string
  header: React.ReactNode
  align?: "left" | "right" | "center"
  /** Sortable by `values[id]` (or the cell text). Defaults to true when there is a header. */
  sortable?: boolean
  /** Hide below a breakpoint to keep narrow screens readable. */
  hideBelow?: "sm" | "md" | "lg" | "xl" | "2xl"
  /** Let long prose wrap (reasons, descriptions, item lists). Other cells stay on one line. */
  wrap?: boolean
  className?: string
  headClassName?: string
}

export interface GridRow {
  id: string
  cells: Record<string, React.ReactNode>
  /** Primitive values for sorting and search, keyed by column id. */
  values?: Record<string, GridValue>
  className?: string
}

export interface DataGridProps {
  columns: GridColumn[]
  rows: GridRow[]
  /** Show the search box (default: when there are more than 8 rows). */
  searchable?: boolean
  searchPlaceholder?: string
  /** Rows per page; 0 disables pagination. */
  pageSize?: number
  initialSort?: { id: string; desc?: boolean }
  emptyState?: React.ReactNode
  /** Extra controls rendered on the right of the toolbar. */
  toolbar?: React.ReactNode
  /** Rendered as a table footer row (totals). */
  footer?: GridRow
  /** Remove the outer border when the grid already sits inside a card. */
  bare?: boolean
  dense?: boolean
  className?: string
  caption?: string
}

const HIDE: Record<NonNullable<GridColumn["hideBelow"]>, string> = {
  sm: "hidden sm:table-cell",
  "2xl": "hidden 2xl:table-cell",
  md: "hidden md:table-cell",
  lg: "hidden lg:table-cell",
  xl: "hidden xl:table-cell",
}

const ALIGN = {
  left: "text-left",
  right: "text-right",
  center: "text-center",
} as const

/** Visible text of a rendered cell — the fallback for sorting and search. */
function textOf(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean")
    return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(" ")
  if (typeof node === "object" && "_payload" in node) {
    // A resolved lazy reference from the RSC payload.
    const payload = (
      node as { _payload?: { status?: string; value?: React.ReactNode } }
    )._payload
    return payload?.status === "fulfilled" ? textOf(payload.value) : ""
  }
  if (typeof node === "object" && "props" in node) {
    const props = (node as { props?: { children?: React.ReactNode } }).props
    return props?.children !== undefined ? textOf(props.children) : ""
  }
  return ""
}

/** "₹1,20,000.50", "−250", "42%" → number; anything else stays text. */
function sortableValue(text: string): GridValue {
  const trimmed = text.replace(/\s+/g, " ").trim()
  if (!trimmed) return null
  const numeric = trimmed.replace(/[₹$,%\s]/g, "").replace(/^−/, "-")
  if (/^-?\d+(\.\d+)?$/.test(numeric)) return Number(numeric)
  return trimmed
}

function normalise(value: GridValue) {
  if (value === null || value === undefined) return ""
  return String(value).toLowerCase()
}

export function DataGrid({
  columns,
  rows,
  searchable,
  searchPlaceholder = "Search…",
  pageSize = 20,
  initialSort,
  emptyState,
  toolbar,
  footer,
  bare = false,
  dense = false,
  className,
  caption,
}: DataGridProps) {
  const [sorting, setSorting] = useState<SortingState>(
    initialSort ? [{ id: initialSort.id, desc: initialSort.desc ?? false }] : []
  )
  const [globalFilter, setGlobalFilter] = useState("")

  // Explicit values win; otherwise read the rendered cell's text. This runs only
  // when the user sorts or searches (after hydration), so server and client
  // markup always match. `initialSort` should target columns with `values`.
  const valueOf = (row: GridRow, id: string): GridValue =>
    row.values && id in row.values
      ? row.values[id]
      : sortableValue(textOf(row.cells[id]))

  const columnDefs = useMemo<ColumnDef<GridRow>[]>(
    () =>
      columns.map((column) => {
        return {
          id: column.id,
          accessorFn: (row) => valueOf(row, column.id),
          header: () => column.header,
          cell: ({ row }) => row.original.cells[column.id] ?? null,
          enableSorting: column.sortable ?? Boolean(column.header),
          sortUndefined: "last",
          sortingFn: (a, b, id) => {
            const left = a.getValue<GridValue>(id)
            const right = b.getValue<GridValue>(id)
            if (left === right) return 0
            if (left === null || left === undefined) return 1
            if (right === null || right === undefined) return -1
            if (typeof left === "number" && typeof right === "number")
              return left - right
            return String(left).localeCompare(String(right), undefined, {
              numeric: true,
            })
          },
        }
      }),
     
    [columns]
  )

  const showSearch = searchable ?? rows.length > 8
  const paginate = pageSize > 0 && rows.length > pageSize

  // TanStack returns non-memoisable functions; the React Compiler skips this.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
    columns: columnDefs,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: (row, _columnId, filter: string) => {
      const needle = filter.trim().toLowerCase()
      if (!needle) return true
      const haystack = columns
        .map((column) => normalise(valueOf(row.original, column.id)))
        .join(" ")
      return needle.split(/\s+/).every((part) => haystack.includes(part))
    },
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    ...(paginate ? { getPaginationRowModel: getPaginationRowModel() } : {}),
    initialState: {
      pagination: { pageIndex: 0, pageSize: pageSize || 10_000 },
    },
    autoResetPageIndex: true,
  })

  const visibleRows = table.getRowModel().rows
  const filteredCount = table.getFilteredRowModel().rows.length
  const { pageIndex } = table.getState().pagination
  const first = filteredCount === 0 ? 0 : pageIndex * pageSize + 1
  const last = paginate
    ? Math.min((pageIndex + 1) * pageSize, filteredCount)
    : filteredCount
  const columnById = new Map(columns.map((column) => [column.id, column]))

  return (
    <div className={cn("min-w-0 space-y-3", className)}>
      {showSearch || toolbar ? (
        <div
          className={cn(
            "flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between",
            bare && "px-4 pt-1"
          )}
        >
          {showSearch ? (
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={globalFilter}
                onChange={(event) => setGlobalFilter(event.target.value)}
                placeholder={searchPlaceholder}
                aria-label="Search table"
                className="h-8 pl-8"
              />
            </div>
          ) : (
            <span />
          )}
          {toolbar ? (
            <div className="flex flex-wrap items-center gap-2">{toolbar}</div>
          ) : null}
        </div>
      ) : null}

      <div
        className={cn("overflow-x-auto", !bare && "rounded-lg border bg-card")}
      >
        <Table>
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.map((header) => {
                  const spec = columnById.get(header.column.id)!
                  const canSort = header.column.getCanSort()
                  const sorted = header.column.getIsSorted()
                  return (
                    <TableHead
                      key={header.id}
                      aria-sort={
                        sorted
                          ? sorted === "desc"
                            ? "descending"
                            : "ascending"
                          : undefined
                      }
                      className={cn(
                        "h-9 whitespace-nowrap",
                        ALIGN[spec.align ?? "left"],
                        spec.hideBelow && HIDE[spec.hideBelow],
                        spec.headClassName
                      )}
                    >
                      {canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={cn(
                            "-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                            spec.align === "right" && "flex-row-reverse",
                            sorted && "text-foreground"
                          )}
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                          {sorted === "asc" ? (
                            <ArrowUp className="size-3" />
                          ) : sorted === "desc" ? (
                            <ArrowDown className="size-3" />
                          ) : (
                            <ChevronsUpDown className="size-3 opacity-40" />
                          )}
                        </button>
                      ) : (
                        flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )
                      )}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {visibleRows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={columns.length}
                  className="h-32 text-center"
                >
                  <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
                    <Inbox className="size-5 opacity-50" />
                    {globalFilter
                      ? `Nothing matches “${globalFilter}”.`
                      : (emptyState ?? "No records yet.")}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              visibleRows.map((row) => (
                <TableRow key={row.id} className={row.original.className}>
                  {row.getVisibleCells().map((cell) => {
                    const spec = columnById.get(cell.column.id)!
                    return (
                      <TableCell
                        key={cell.id}
                        className={cn(
                          dense ? "py-1.5" : "py-2.5",
                          ALIGN[spec.align ?? "left"],
                          spec.align === "right" && "tabular-nums",
                          spec.wrap
                            ? "min-w-32 whitespace-normal"
                            : "whitespace-nowrap [&_.text-muted-foreground]:whitespace-normal",
                          spec.hideBelow && HIDE[spec.hideBelow],
                          spec.className
                        )}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
          {footer && visibleRows.length > 0 ? (
            <TableFooter>
              <TableRow
                className={cn("hover:bg-transparent", footer.className)}
              >
                {columns.map((column) => (
                  <TableCell
                    key={column.id}
                    className={cn(
                      "py-2.5 font-medium",
                      ALIGN[column.align ?? "left"],
                      column.align === "right" && "tabular-nums",
                      column.hideBelow && HIDE[column.hideBelow]
                    )}
                  >
                    {footer.cells[column.id] ?? null}
                  </TableCell>
                ))}
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </div>

      {paginate || (showSearch && globalFilter) ? (
        <div
          className={cn(
            "flex flex-col items-center justify-between gap-2 sm:flex-row",
            bare && "px-4 pb-1"
          )}
        >
          <p className="text-xs text-muted-foreground tabular-nums">
            {filteredCount === 0
              ? "No results"
              : `Showing ${first}–${last} of ${filteredCount}${filteredCount !== rows.length ? ` (filtered from ${rows.length})` : ""}`}
          </p>
          {paginate ? (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!table.getCanPreviousPage()}
                onClick={() => table.previousPage()}
              >
                <ChevronLeft /> Previous
              </Button>
              <span className="px-1 text-xs text-muted-foreground tabular-nums">
                Page {pageIndex + 1} of {Math.max(1, table.getPageCount())}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={!table.getCanNextPage()}
                onClick={() => table.nextPage()}
              >
                Next <ChevronRight />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

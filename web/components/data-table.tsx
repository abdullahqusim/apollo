"use client";

import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type Column,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronRight, EllipsisVertical, Pencil, Trash2 } from "lucide-react";
import { Fragment, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/** Column header that sorts the column when clicked. */
export function SortableHeader<T>({ column, label }: { column: Column<T>; label: string }) {
  const sorted = column.getIsSorted();
  const Icon = sorted === "asc" ? ArrowUp : ArrowDown;
  return (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-3"
      onClick={() => column.toggleSorting(sorted === "asc")}
    >
      {label}
      {sorted && <Icon aria-hidden />}
    </Button>
  );
}

export type RowActions<T> = {
  onEdit: (row: T) => void;
  onDelete: (row: T) => void;
};

/** Last column: a three-dot menu with Edit and Delete. */
export function actionsColumn<T>(
  nameOf: (row: T) => string,
  actions: RowActions<T>,
): ColumnDef<T> {
  return {
    id: "actions",
    enableSorting: false,
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) => (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${nameOf(row.original)}`}
            />
          }
        >
          <EllipsisVertical aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => actions.onEdit(row.original)}>
            <Pencil aria-hidden />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => actions.onDelete(row.original)}>
            <Trash2 aria-hidden />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
  };
}

/** Sortable, searchable table. */
export function DataTable<T>({
  data,
  columns,
  initialSort,
  searchLabel,
  matches,
  emptyText,
  getRowId,
  renderDetail,
}: {
  data: T[];
  columns: ColumnDef<T>[];
  initialSort: SortingState;
  /** Placeholder for the search box, e.g. "Search by name or ID". */
  searchLabel: string;
  /** Whether a row matches the lower-cased search text. */
  matches: (row: T, query: string) => boolean;
  /** Shown when there are no rows at all. */
  emptyText: string;
  /** A stable ID for a row. Needed with `renderDetail`, so open rows survive a reload. */
  getRowId?: (row: T) => string;
  /** When given, each row can be expanded to show this beneath it. */
  renderDetail?: (row: T) => React.ReactNode;
}) {
  const [sorting, setSorting] = useState(initialSort);
  const [search, setSearch] = useState("");
  /** IDs of the rows whose detail is open. */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const columnCount = columns.length + (renderDetail ? 1 : 0);

  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter: search },
    onSortingChange: setSorting,
    onGlobalFilterChange: setSearch,
    globalFilterFn: (row, _columnId, value: string) =>
      matches(row.original, value.trim().toLowerCase()),
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const rows = table.getRowModel().rows;

  return (
    <>
      <Input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={searchLabel}
        aria-label={searchLabel}
        className="max-w-xs"
      />
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {renderDetail && (
                <TableHead className="w-0">
                  <span className="sr-only">Details</span>
                </TableHead>
              )}
              {group.headers.map((header) => (
                <TableHead key={header.id}>
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={columnCount}
                className="h-24 text-center text-muted-foreground"
              >
                {data.length === 0 ? emptyText : "Nothing matches that search."}
              </TableCell>
            </TableRow>
          )}
          {rows.map((row) => {
            const expanded = open.has(row.id);
            return (
              <Fragment key={row.id}>
                <TableRow>
                  {renderDetail && (
                    <TableCell className="w-0 pr-0">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-expanded={expanded}
                        aria-controls={`detail-${row.id}`}
                        aria-label={expanded ? "Hide details" : "Show details"}
                        onClick={() => toggle(row.id)}
                      >
                        <ChevronRight
                          aria-hidden
                          className={expanded ? "rotate-90 transition-transform" : "transition-transform"}
                        />
                      </Button>
                    </TableCell>
                  )}
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
                {renderDetail && expanded && (
                  <TableRow id={`detail-${row.id}`} className="bg-muted/40 hover:bg-muted/40">
                    <TableCell colSpan={columnCount} className="whitespace-normal">
                      {renderDetail(row.original)}
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </>
  );
}

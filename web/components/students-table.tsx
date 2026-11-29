"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useEffect, useMemo, useState } from "react";

import {
  DataTable,
  SortableHeader,
  actionsColumn,
  type RowActions,
} from "@/components/data-table";
import { DeleteDialog } from "@/components/delete-dialog";
import { PageHeader } from "@/components/page-header";
import { RecordLink } from "@/components/record-link";
import { StudentDialog } from "@/components/student-dialog";
import { TargetPill } from "@/components/target-pill";
import { Button } from "@/components/ui/button";
import {
  deleteStudent,
  getStudents,
  getTargets,
  type Student,
  type Target,
} from "@/lib/api";

function buildColumns(
  targets: Target[],
  actions: RowActions<Student>,
): ColumnDef<Student>[] {
  return [
    {
      accessorKey: "id",
      header: ({ column }) => <SortableHeader column={column} label="ID" />,
      cell: ({ row }) => (
        <span className="tabular-nums">{row.original.id}</span>
      ),
    },
    {
      accessorKey: "name",
      header: ({ column }) => <SortableHeader column={column} label="Name" />,
      cell: ({ row }) => (
        <RecordLink href={`/students/${row.original.id}`}>
          {row.original.name}
        </RecordLink>
      ),
    },
    {
      accessorKey: "year",
      header: ({ column }) => <SortableHeader column={column} label="Year" />,
    },
    {
      accessorKey: "clinic_bay",
      header: ({ column }) => <SortableHeader column={column} label="Bay" />,
    },
    ...targets.map((target): ColumnDef<Student> => ({
      id: target.name,
      accessorFn: (student) => student.passes[target.name] ?? 0,
      header: ({ column }) => (
        <SortableHeader column={column} label={target.label} />
      ),
      cell: ({ row, getValue }) => (
        <TargetPill
          target={target}
          passes={getValue<number>()}
          focused={row.original.focus.includes(target.name)}
        />
      ),
    })),
    actionsColumn((student) => student.name, actions),
  ];
}

export function StudentsTable() {
  const [targets, setTargets] = useState<Target[]>([]);
  const [students, setStudents] = useState<Student[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState<Student | null>(null);

  useEffect(() => {
    Promise.all([getTargets(), getStudents()])
      .then(([loadedTargets, loadedStudents]) => {
        setTargets(loadedTargets);
        setStudents(loadedStudents);
      })
      .catch(() =>
        setError("Could not reach the API. Is it running on port 8080?"),
      );
  }, []);

  const columns = useMemo(
    () => buildColumns(targets, { onEdit: setEditing, onDelete: setDeleting }),
    [targets],
  );

  return (
    <>
      <PageHeader title="Students">
        <Button onClick={() => setCreating(true)}>Create student</Button>
      </PageHeader>
      <div className="flex w-full max-w-screen-2xl flex-1 flex-col gap-4 p-4 pt-0">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {students && (
          <DataTable
            data={students}
            columns={columns}
            initialSort={[{ id: "name", desc: false }]}
            searchLabel="Search by name or ID"
            matches={(student, query) =>
              student.name.toLowerCase().includes(query) ||
              String(student.id).includes(query)
            }
            emptyText="No students yet. Create one to get started."
          />
        )}

        <StudentDialog
          open={creating}
          onOpenChange={setCreating}
          onSaved={(student) =>
            setStudents((current) => [...(current ?? []), student])
          }
        />
        <StudentDialog
          // Remount per student so the form starts from that student's values.
          key={editing?.id}
          student={editing ?? undefined}
          targets={targets}
          open={editing !== null}
          onOpenChange={(open) => !open && setEditing(null)}
          onSaved={(saved) =>
            setStudents((current) =>
              (current ?? []).map((student) =>
                student.id === saved.id ? saved : student,
              ),
            )
          }
        />
        <DeleteDialog
          name={deleting?.name ?? null}
          onOpenChange={(open) => !open && setDeleting(null)}
          onConfirm={async () => {
            if (!deleting) return;
            await deleteStudent(deleting.id);
            setStudents((current) =>
              (current ?? []).filter((student) => student.id !== deleting.id),
            );
          }}
        />
      </div>
    </>
  );
}

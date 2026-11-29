"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useLiveEvents } from "@/hooks/use-live-events";
import {
  DataTable,
  SortableHeader,
  actionsColumn,
  type RowActions,
} from "@/components/data-table";
import { DeleteDialog } from "@/components/delete-dialog";
import { PageHeader } from "@/components/page-header";
import { PatientDialog } from "@/components/patient-dialog";
import { RecordLink } from "@/components/record-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  deletePatient,
  getPatients,
  getStudents,
  type Patient,
  type Student,
} from "@/lib/api";
import { summariseAvailability } from "@/lib/availability";
import { sexLabel } from "@/lib/sex";
import { ageFrom } from "@/lib/age";

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function buildColumns(
  studentNames: Map<number, string>,
  actions: RowActions<Patient>,
): ColumnDef<Patient>[] {
  const studentOf = (patient: Patient) =>
    patient.student_id === null
      ? ""
      : (studentNames.get(patient.student_id) ?? "");
  return [
    {
      accessorKey: "name",
      header: ({ column }) => <SortableHeader column={column} label="Name" />,
      cell: ({ row }) => (
        <RecordLink href={`/patients/${row.original.id}`}>
          {row.original.name}
        </RecordLink>
      ),
    },
    {
      accessorKey: "date_of_birth",
      header: ({ column }) => (
        <SortableHeader column={column} label="Date of birth" />
      ),
      cell: ({ row }) => DATE.format(new Date(row.original.date_of_birth)),
    },
    {
      id: "age",
      accessorFn: (patient) => ageFrom(patient.date_of_birth),
      header: ({ column }) => <SortableHeader column={column} label="Age" />,
    },
    {
      accessorKey: "sex",
      header: ({ column }) => <SortableHeader column={column} label="Sex" />,
      cell: ({ row }) => sexLabel(row.original.sex),
    },
    {
      accessorKey: "phone",
      header: ({ column }) => <SortableHeader column={column} label="Phone" />,
      cell: ({ row }) => (
        <span className="tabular-nums">{row.original.phone}</span>
      ),
    },
    {
      id: "email",
      accessorFn: (patient) => patient.email ?? "",
      header: ({ column }) => <SortableHeader column={column} label="Email" />,
      cell: ({ getValue }) =>
        getValue<string>() || (
          <span className="text-muted-foreground">None</span>
        ),
    },
    {
      accessorKey: "address",
      header: ({ column }) => (
        <SortableHeader column={column} label="Address" />
      ),
    },
    {
      id: "availability",
      enableSorting: false,
      header: "Availability",
      cell: ({ row }) => {
        const days = summariseAvailability(row.original.availability);
        if (days.length === 0)
          return <span className="text-muted-foreground">None</span>;
        return (
          <div className="flex gap-1">
            {days.map((day) => (
              <Badge key={day} variant="secondary">
                {day}
              </Badge>
            ))}
          </div>
        );
      },
    },
    {
      id: "student",
      accessorFn: studentOf,
      header: ({ column }) => (
        <SortableHeader column={column} label="Student" />
      ),
      cell: ({ row, getValue }) =>
        row.original.student_id !== null && getValue<string>() ? (
          <RecordLink href={`/students/${row.original.student_id}`}>
            {getValue<string>()}
          </RecordLink>
        ) : (
          <span className="text-muted-foreground">Unassigned</span>
        ),
    },
    {
      accessorKey: "created_at",
      header: ({ column }) => <SortableHeader column={column} label="Added" />,
      cell: ({ row }) => DATE.format(new Date(row.original.created_at)),
    },
    actionsColumn((patient) => patient.name, actions),
  ];
}

export function PatientsTable() {
  const [patients, setPatients] = useState<Patient[] | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [deleting, setDeleting] = useState<Patient | null>(null);

  const load = useCallback(() => {
    Promise.all([getPatients(), getStudents()])
      .then(([loadedPatients, loadedStudents]) => {
        setPatients(loadedPatients);
        setStudents(loadedStudents);
      })
      .catch(() =>
        setError("Could not reach the API. Is it running on port 8080?"),
      );
  }, []);

  useEffect(load, [load]);
  // A patient registering from their phone shows up straight away.
  useLiveEvents(load);

  const columns = useMemo(
    () =>
      buildColumns(
        new Map(students.map((student) => [student.id, student.name])),
        {
          onEdit: setEditing,
          onDelete: setDeleting,
        },
      ),
    [students],
  );

  return (
    <>
      <PageHeader title="Patients">
        <Button onClick={() => setCreating(true)}>Create patient</Button>
      </PageHeader>
      <div className="flex w-full max-w-screen-2xl flex-1 flex-col gap-4 p-4 pt-0">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {patients && (
          <DataTable
            data={patients}
            columns={columns}
            initialSort={[{ id: "name", desc: false }]}
            searchLabel="Search by name or phone"
            matches={(patient, query) =>
              patient.name.toLowerCase().includes(query) ||
              patient.phone
                .replace(/\s/g, "")
                .includes(query.replace(/\s/g, ""))
            }
            emptyText="No patients yet. Create one to get started."
          />
        )}

        <PatientDialog
          students={students}
          open={creating}
          onOpenChange={setCreating}
          onSaved={(patient) =>
            setPatients((current) => [...(current ?? []), patient])
          }
        />
        <PatientDialog
          // Remount per patient so the form starts from that patient's values.
          key={editing?.id}
          patient={editing ?? undefined}
          students={students}
          open={editing !== null}
          onOpenChange={(open) => !open && setEditing(null)}
          onSaved={(saved) =>
            setPatients((current) =>
              (current ?? []).map((patient) =>
                patient.id === saved.id ? saved : patient,
              ),
            )
          }
        />
        <DeleteDialog
          name={deleting?.name ?? null}
          onOpenChange={(open) => !open && setDeleting(null)}
          onConfirm={async () => {
            if (!deleting) return;
            await deletePatient(deleting.id);
            setPatients((current) =>
              (current ?? []).filter((patient) => patient.id !== deleting.id),
            );
          }}
        />
      </div>
    </>
  );
}

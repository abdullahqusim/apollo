"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { AppointmentList } from "@/components/appointment-list";
import { CallList } from "@/components/call-list";
import { DeleteDialog } from "@/components/delete-dialog";
import { PageHeader } from "@/components/page-header";
import { PatientDialog } from "@/components/patient-dialog";
import { PatientMessages } from "@/components/patient-messages";
import { RecordLink } from "@/components/record-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLiveEvents } from "@/hooks/use-live-events";
import { ageFrom } from "@/lib/age";
import {
  deletePatient,
  getAppointments,
  getCalls,
  getPatient,
  getStudents,
  type Appointment,
  type Call,
  type Patient,
  type Student,
} from "@/lib/api";
import { summariseAvailability } from "@/lib/availability";
import { sexLabel } from "@/lib/sex";

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const NONE = <span className="text-muted-foreground">None</span>;

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function PatientRecord({ id }: { id: string }) {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [calls, setCalls] = useState<Call[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const router = useRouter();

  const load = useCallback(() => {
    Promise.all([
      getPatient(id),
      getStudents(),
      getAppointments({ patientId: id }),
      getCalls(id),
    ])
      .then(
        ([loadedPatient, loadedStudents, loadedAppointments, loadedCalls]) => {
          setPatient(loadedPatient);
          setStudents(loadedStudents);
          setAppointments(loadedAppointments);
          setCalls(loadedCalls);
        },
      )
      .catch((cause) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not load this patient.",
        ),
      );
  }, [id]);

  useEffect(load, [load]);
  // A booking or move made from the patient's phone shows up without a refresh.
  useLiveEvents(load);

  const student = students.find(
    (candidate) => candidate.id === patient?.student_id,
  );
  const availability = patient
    ? summariseAvailability(patient.availability)
    : [];

  return (
    <>
      <PageHeader
        title={patient?.name ?? "Patient"}
        parent={{ href: "/patients", label: "Patients" }}
      >
        {patient && (
          <>
            <Button variant="outline" onClick={() => setEditing(true)}>
              Edit patient
            </Button>
            <Button variant="destructive" onClick={() => setDeleting(true)}>
              Delete patient
            </Button>
          </>
        )}
      </PageHeader>
      <div className="flex w-full flex-1 flex-col gap-4 p-4 pt-0 xl:flex-row xl:items-start">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {patient && (
          <>
            {/* The record on the left; the conversation beside it on wide screens. */}
            <div className="flex w-full min-w-0 max-w-3xl flex-col gap-4">
              <Card>
                <CardHeader>
                  <CardTitle>Details</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                    <Field label="Name">{patient.name}</Field>
                    <Field label="Date of birth">
                      {DATE.format(new Date(patient.date_of_birth))} (age{" "}
                      {ageFrom(patient.date_of_birth)})
                    </Field>
                    <Field label="Sex">{sexLabel(patient.sex)}</Field>
                    <Field label="Phone">{patient.phone}</Field>
                    <Field label="Email">{patient.email ?? NONE}</Field>
                    <Field label="Address">{patient.address}</Field>
                    <Field label="Assigned student">
                      {student ? (
                        <RecordLink href={`/students/${student.id}`}>
                          {student.name}
                        </RecordLink>
                      ) : (
                        <span className="text-muted-foreground">
                          Unassigned
                        </span>
                      )}
                    </Field>
                    <Field label="Availability">
                      {availability.length === 0 ? (
                        NONE
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {availability.map((day) => (
                            <Badge key={day} variant="secondary">
                              {day}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </Field>
                    <Field label="Added">
                      {DATE.format(new Date(patient.created_at))}
                    </Field>
                  </dl>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Appointments</CardTitle>
                </CardHeader>
                <CardContent>
                  <AppointmentList appointments={appointments} show="student" />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Calls</CardTitle>
                </CardHeader>
                <CardContent>
                  <CallList calls={calls} />
                </CardContent>
              </Card>
            </div>

            <PatientMessages
              patient={patient}
              className="h-[32rem] w-full xl:sticky xl:top-4 xl:h-[calc(100svh-6rem)] xl:max-w-md"
            />

            <PatientDialog
              patient={patient}
              students={students}
              open={editing}
              onOpenChange={setEditing}
              onSaved={setPatient}
            />

            <DeleteDialog
              name={deleting ? patient.name : null}
              onOpenChange={setDeleting}
              onConfirm={async () => {
                await deletePatient(patient.id);
                router.push("/patients");
              }}
            />
          </>
        )}
      </div>
    </>
  );
}

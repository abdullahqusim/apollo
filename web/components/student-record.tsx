"use client";

import { useEffect, useState } from "react";

import { AppointmentList } from "@/components/appointment-list";
import { PageHeader } from "@/components/page-header";
import { RecordLink } from "@/components/record-link";
import { StudentDialog } from "@/components/student-dialog";
import { TargetProgress } from "@/components/target-progress";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getAppointments,
  getPatients,
  getStudent,
  getTargets,
  type Appointment,
  type Patient,
  type Student,
  type Target,
} from "@/lib/api";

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

export function StudentRecord({ id }: { id: number }) {
  const [student, setStudent] = useState<Student | null>(null);
  const [targets, setTargets] = useState<Target[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    Promise.all([
      getStudent(id),
      getTargets(),
      getPatients(),
      getAppointments({ studentId: id }),
    ])
      .then(
        ([loadedStudent, loadedTargets, allPatients, loadedAppointments]) => {
          setAppointments(loadedAppointments);
          setStudent(loadedStudent);
          setTargets(loadedTargets);
          setPatients(
            allPatients.filter((patient) => patient.student_id === id),
          );
        },
      )
      .catch((cause) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not load this student.",
        ),
      );
  }, [id]);

  return (
    <>
      <PageHeader
        title={student?.name ?? "Student"}
        parent={{ href: "/students", label: "Students" }}
      >
        {student && (
          <Button variant="outline" onClick={() => setEditing(true)}>
            Edit student
          </Button>
        )}
      </PageHeader>
      <div className="flex w-full max-w-3xl flex-1 flex-col gap-4 p-4 pt-0">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {student && (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Details</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                  <Field label="ID">
                    <span className="tabular-nums">{student.id}</span>
                  </Field>
                  <Field label="Name">{student.name}</Field>
                  <Field label="Year">Year {student.year}</Field>
                  <Field label="Clinic bay">{student.clinic_bay}</Field>
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Targets</CardTitle>
              </CardHeader>
              <CardContent>
                <TargetProgress student={student} targets={targets} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Patients</CardTitle>
              </CardHeader>
              <CardContent>
                {patients.length === 0 ? (
                  <p className="text-muted-foreground">No patients assigned.</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {patients.map((patient) => (
                      <li key={patient.id}>
                        <RecordLink href={`/patients/${patient.id}`}>
                          {patient.name}
                        </RecordLink>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Appointments</CardTitle>
              </CardHeader>
              <CardContent>
                <AppointmentList appointments={appointments} show="patient" />
              </CardContent>
            </Card>

            <StudentDialog
              student={student}
              targets={targets}
              open={editing}
              onOpenChange={setEditing}
              onSaved={setStudent}
            />
          </>
        )}
      </div>
    </>
  );
}

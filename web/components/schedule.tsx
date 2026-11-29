"use client";

import { addDays, differenceInMinutes } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { AppointmentDialog } from "@/components/appointment-dialog";
import { DatePicker, fromIsoDate, toIsoDate } from "@/components/date-picker";
import { DayGrid, type Bay } from "@/components/day-grid";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  getAppointments,
  getPatients,
  getStudents,
  updateAppointment,
  type Appointment,
  type Patient,
  type Student,
} from "@/lib/api";
import { useLiveEvents } from "@/hooks/use-live-events";
import { clinicDay, stepClinicDay } from "@/lib/schedule";

/** What the appointment dialog is open for. */
type Editing =
  | { appointment: Appointment }
  | { start?: Date; minutes?: number; studentIds?: number[] }
  | null;

export default function Schedule() {
  const [day, setDay] = useState(() => clinicDay(new Date()));
  const [appointments, setAppointments] = useState<Appointment[] | null>(null);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [editing, setEditing] = useState<Editing>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const load = useCallback(() => {
    getAppointments({ from: day, to: addDays(day, 1) })
      .then(setAppointments)
      .catch(() =>
        setError("Could not reach the API. Is it running on port 8080?"),
      );
  }, [day]);

  useEffect(load, [load]);

  function changeStatus(
    appointment: Appointment,
    status: Appointment["status"],
  ) {
    setError(null);
    updateAppointment(appointment.id, {
      starts_at: appointment.starts_at,
      duration_minutes: differenceInMinutes(
        new Date(appointment.ends_at),
        new Date(appointment.starts_at),
      ),
      status,
    })
      .then(load)
      .catch((cause) =>
        setError(cause instanceof Error ? cause.message : String(cause)),
      );
  }

  const loadPeople = useCallback(() => {
    Promise.all([getPatients(), getStudents()])
      .then(([loadedPatients, loadedStudents]) => {
        setPatients(loadedPatients);
        setStudents(loadedStudents);
      })
      .catch(() =>
        setError("Could not reach the API. Is it running on port 8080?"),
      );
  }, []);

  useEffect(loadPeople, [loadPeople]);

  // A patient registering or booking from their phone shows up straight away.
  const reload = useCallback(() => {
    load();
    loadPeople();
  }, [load, loadPeople]);
  useLiveEvents(reload);

  // One column per bay that has a student, in bay order.
  const bays = useMemo<Bay[]>(() => {
    const byNumber = new Map<number, Student[]>();
    for (const student of students) {
      byNumber.set(student.clinic_bay, [
        ...(byNumber.get(student.clinic_bay) ?? []),
        student,
      ]);
    }
    return [...byNumber.entries()]
      .sort(([a], [b]) => a - b)
      .map(([number, inBay]) => ({ number, students: inBay }));
  }, [students]);

  return (
    <>
      <PageHeader title="Schedule">
        <Button onClick={() => setEditing({ start: day })}>
          Create appointment
        </Button>
      </PageHeader>
      <div className="flex w-full flex-1 flex-col gap-4 p-4 pt-0">
        {/* The date picker shows the day; the arrows step it and Today resets it. */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous day"
            onClick={() => setDay(stepClinicDay(day, -1))}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <div className="w-64">
            <DatePicker
              id="schedule-date"
              value={toIsoDate(day)}
              onChange={(value) => setDay(fromIsoDate(value))}
              disabled={(date) => date.getDay() === 0 || date.getDay() === 6}
            />
          </div>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next day"
            onClick={() => setDay(stepClinicDay(day, 1))}
          >
            <ChevronRight aria-hidden />
          </Button>
          <Button
            variant="outline"
            onClick={() => setDay(clinicDay(new Date()))}
          >
            Today
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {appointments && bays.length === 0 && (
          <p className="text-muted-foreground">
            No students yet. Each student&apos;s bay becomes a column here.
          </p>
        )}

        {appointments && bays.length > 0 && (
          <div className="overflow-x-auto">
            <DayGrid
              day={day}
              bays={bays}
              appointments={appointments}
              onSlotSelect={(bay, start, minutes) =>
                setEditing({
                  start,
                  minutes: minutes ?? undefined,
                  studentIds: bay.students.map((student) => student.id),
                })
              }
              onOpen={(appointment) => router.push(`/appointments/${appointment.id}`)}
              onEdit={(appointment) => setEditing({ appointment })}
              onStatusChange={changeStatus}
            />
          </div>
        )}

        {editing && (
          <AppointmentDialog
            appointment={
              "appointment" in editing ? editing.appointment : undefined
            }
            start={"start" in editing ? editing.start : undefined}
            minutes={"minutes" in editing ? editing.minutes : undefined}
            studentIds={
              "studentIds" in editing ? editing.studentIds : undefined
            }
            patients={patients}
            students={students}
            open
            onOpenChange={(open) => !open && setEditing(null)}
            onSaved={load}
          />
        )}
      </div>
    </>
  );
}

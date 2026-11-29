"use client";

import { differenceInMinutes, format } from "date-fns";
import { useState, type FormEvent } from "react";

import { DatePicker, toIsoDate } from "@/components/date-picker";
import { RecordLink } from "@/components/record-link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createAppointment,
  updateAppointment,
  type Appointment,
  type Patient,
  type Student,
} from "@/lib/api";
import {
  CLOSE_HOUR,
  MAX_MINUTES,
  START_TIMES,
  minutesOf,
  timeOf,
} from "@/lib/schedule";

const DAY_IDS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const TIME_ITEMS = START_TIMES.map((time) => ({ value: time, label: time }));
/** Books an appointment, or edits `appointment` when one is given. */
export function AppointmentDialog({
  appointment,
  start,
  minutes,
  studentIds,
  patients,
  students,
  open,
  onOpenChange,
  onSaved,
}: {
  appointment?: Appointment;
  /** When booking from a click on the grid: the time that was clicked. */
  start?: Date;
  /** When booking from a drag on the grid: the length that was dragged. */
  minutes?: number;
  /** When booking from a bay's column: the students in that bay. */
  studentIds?: number[];
  patients: Patient[];
  students: Student[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (appointment: Appointment) => void;
}) {
  const editing = appointment !== undefined;
  const from = appointment ? new Date(appointment.starts_at) : start;

  const [patientId, setPatientId] = useState<string | null>(
    appointment?.patient_id ?? null,
  );
  const [date, setDate] = useState(from ? toIsoDate(from) : "");
  // Booking from the grid gives a start time. The header button gives only the
  // day, so Start and End are left for the person to choose.
  const fromTime = from ? format(from, "HH:mm") : "";
  const [time, setTime] = useState<string | null>(
    START_TIMES.includes(fromTime) ? fromTime : null,
  );
  // Kept as a length so that moving the start moves the end with it.
  const [length, setLength] = useState<number | null>(
    appointment
      ? differenceInMinutes(
          new Date(appointment.ends_at),
          new Date(appointment.starts_at),
        )
      : time === null
        ? null
        : (minutes ?? 45),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // The appointment is always with the patient's assigned student, so the student is
  // chosen first (already known when booking from a bay) and narrows the patients.
  const candidates = studentIds
    ? students.filter((candidate) => studentIds.includes(candidate.id))
    : students;
  const [studentId, setStudentId] = useState<number | null>(
    appointment?.student_id ??
      (candidates.length === 1 ? candidates[0].id : null),
  );
  const student = students.find((candidate) => candidate.id === studentId);
  const studentItems = candidates.map((candidate) => ({
    value: String(candidate.id),
    label: candidate.name,
  }));
  const patientItems = patients
    .filter((candidate) => candidate.student_id === studentId)
    .map((candidate) => ({ value: candidate.id, label: candidate.name }));
  const patient = patients.find((candidate) => candidate.id === patientId);

  // End times on offer: after the start, up to closing time and the 4-hour maximum.
  const startMinutes = time === null ? null : minutesOf(time);
  const latestEnd =
    startMinutes === null
      ? 0
      : Math.min(CLOSE_HOUR * 60, startMinutes + MAX_MINUTES);
  const endMinutes =
    startMinutes === null || length === null
      ? null
      : Math.min(startMinutes + length, latestEnd);
  const endItems = [];
  if (startMinutes !== null) {
    for (let end = startMinutes + 15; end <= latestEnd; end += 15) {
      endItems.push({ value: timeOf(end), label: timeOf(end) });
    }
  }

  async function save(status: Appointment["status"]) {
    if (!patientId) return setError("Choose a patient.");
    if (!date) return setError("Choose a date.");
    if (time === null || startMinutes === null || endMinutes === null) {
      return setError("Choose a start and end time.");
    }
    const body = {
      starts_at: new Date(`${date}T${time}:00`).toISOString(),
      duration_minutes: endMinutes - startMinutes,
    };
    setSaving(true);
    setError(null);
    try {
      onSaved(
        editing
          ? await updateAppointment(appointment.id, { ...body, status })
          : await createAppointment({ patient_id: patientId, ...body }),
      );
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save(appointment?.status ?? "scheduled");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* min-w-0 keeps wide content from pushing past the dialog edge. */}
        <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit appointment" : "Create appointment"}
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              {editing || candidates.length === 1 ? (
                <>
                  <span className="text-sm font-medium">Student</span>
                  <p className="text-sm">
                    {student && (
                      <>
                        <RecordLink href={`/students/${student.id}`}>
                          {student.name}
                        </RecordLink>
                      </>
                    )}
                  </p>
                </>
              ) : (
                <>
                  <Label htmlFor="student">Student</Label>
                  <Select
                    items={studentItems}
                    value={studentId === null ? null : String(studentId)}
                    onValueChange={(value) => {
                      setStudentId(value === null ? null : Number(value));
                      // The patients on offer belong to the chosen student.
                      setPatientId(null);
                    }}
                  >
                    <SelectTrigger id="student" className="w-full">
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent>
                      {studentItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
              )}
            </div>

            <div className="flex flex-col gap-2">
              {editing ? (
                <>
                  <span className="text-sm font-medium">Patient</span>
                  <p className="text-sm">
                    <RecordLink href={`/patients/${appointment.patient_id}`}>
                      {appointment.patient_name}
                    </RecordLink>
                  </p>
                </>
              ) : (
                <>
                  <Label htmlFor="patient">Patient</Label>
                  <Select
                    items={patientItems}
                    value={patientId}
                    onValueChange={setPatientId}
                    disabled={studentId === null || patientItems.length === 0}
                  >
                    <SelectTrigger id="patient" className="w-full">
                      <SelectValue
                        placeholder={
                          studentId === null
                            ? "Choose a student first"
                            : patientItems.length === 0
                              ? "This student has no patients"
                              : "Select"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {patientItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="date">Date</Label>
              <DatePicker
                id="date"
                value={date}
                onChange={setDate}
                // Weekdays only, and only the days this patient can attend.
                disabled={(day) =>
                  day.getDay() === 0 ||
                  day.getDay() === 6 ||
                  (patient !== undefined &&
                    !patient.availability.includes(DAY_IDS[day.getDay()]))
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="time">Start</Label>
                <Select
                  items={TIME_ITEMS}
                  value={time}
                  onValueChange={(value) => value && setTime(value)}
                >
                  <SelectTrigger id="time" className="w-full">
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    {TIME_ITEMS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="end">End</Label>
                <Select
                  items={endItems}
                  value={endMinutes === null ? null : timeOf(endMinutes)}
                  disabled={startMinutes === null}
                  onValueChange={(value) =>
                    value &&
                    startMinutes !== null &&
                    setLength(minutesOf(value) - startMinutes)
                  }
                >
                  <SelectTrigger id="end" className="w-full">
                    <SelectValue
                      placeholder={
                        startMinutes === null
                          ? "Choose a start first"
                          : "Select"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {endItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter className="flex-wrap sm:justify-start">
            <Button type="submit" disabled={saving}>
              {editing ? "Save changes" : "Create appointment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

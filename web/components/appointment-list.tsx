import { format } from "date-fns";

import { RecordLink } from "@/components/record-link";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Appointment } from "@/lib/api";

// Pill colours match the schedule: blue scheduled, yellow in progress, green completed.
const STATUS = {
  scheduled: {
    label: "Scheduled",
    className: "border-transparent bg-primary/10 text-primary",
  },
  in_progress: {
    label: "In progress",
    className:
      "border-transparent bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300",
  },
  completed: {
    label: "Completed",
    className:
      "border-transparent bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  },
  did_not_attend: {
    label: "Did not attend",
    className:
      "border-transparent bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  },
  cancelled: {
    label: "Cancelled",
    className: "border-transparent bg-muted text-muted-foreground",
  },
};

/** The coloured pill for an appointment's status. */
export function StatusBadge({ status }: { status: Appointment["status"] }) {
  return (
    <Badge variant="outline" className={STATUS[status].className}>
      {STATUS[status].label}
    </Badge>
  );
}

/** Appointments in time order. `show` picks whose name appears on each row. */
export function AppointmentList({
  appointments,
  show,
}: {
  appointments: Appointment[];
  show: "patient" | "student";
}) {
  if (appointments.length === 0) {
    return <p className="text-muted-foreground">No appointments.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Time</TableHead>
          <TableHead>{show === "patient" ? "Patient" : "Student"}</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {appointments.map((appointment) => (
          <TableRow key={appointment.id}>
            <TableCell className="whitespace-nowrap">
              {/* Opens the visit: the patient's chart and the notes for it. */}
              <RecordLink href={`/appointments/${appointment.id}`}>
                {format(new Date(appointment.starts_at), "EEE d MMM yyyy")}
              </RecordLink>
            </TableCell>
            <TableCell className="whitespace-nowrap tabular-nums">
              {format(new Date(appointment.starts_at), "HH:mm")} –{" "}
              {format(new Date(appointment.ends_at), "HH:mm")}
            </TableCell>
            <TableCell className="whitespace-nowrap">
              {show === "patient" ? (
                <RecordLink href={`/patients/${appointment.patient_id}`}>
                  {appointment.patient_name}
                </RecordLink>
              ) : (
                <RecordLink href={`/students/${appointment.student_id}`}>
                  {appointment.student_name}
                </RecordLink>
              )}
            </TableCell>
            <TableCell>
              <StatusBadge status={appointment.status} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

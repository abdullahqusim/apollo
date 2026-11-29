import { format } from "date-fns";

import { RecordLink } from "@/components/record-link";
import { Card, CardContent } from "@/components/ui/card";
import { ageFrom } from "@/lib/age";
import type { Appointment, History, Patient } from "@/lib/api";
import { sexLabel } from "@/lib/sex";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-t pt-3">
      <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h2>
      {children}
    </div>
  );
}

/**
 * Who the visit is for, kept in view on every tab: identity, what today's
 * visit is, when they were last seen, and their medications.
 */
export function PatientPanel({
  appointment,
  patient,
  history,
  reason,
  lastVisit,
}: {
  appointment: Appointment;
  patient: Patient | null;
  history: History | null;
  /** Why they are here today, in a few words. */
  reason: string | null;
  lastVisit: Appointment | null;
}) {
  const initials = appointment.patient_name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <Card className="w-full shrink-0 xl:sticky xl:top-4 xl:w-64">
      <CardContent className="flex flex-col gap-3 text-sm">
        <div className="flex flex-col items-center gap-2 text-center">
          <div
            aria-hidden
            className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-xl font-medium text-primary"
          >
            {initials}
          </div>
          <div className="flex flex-col">
            <RecordLink href={`/patients/${appointment.patient_id}`}>
              {appointment.patient_name}
            </RecordLink>
            {patient && (
              <>
                <span className="text-muted-foreground">
                  {sexLabel(patient.sex)}, {ageFrom(patient.date_of_birth)} ·{" "}
                  {format(new Date(patient.date_of_birth), "d MMM yyyy")}
                </span>
                <span className="text-muted-foreground tabular-nums">{patient.phone}</span>
              </>
            )}
          </div>
        </div>

        <Section title="This visit">
          <span className="font-medium tabular-nums">
            {format(new Date(appointment.starts_at), "EEE d MMM")},{" "}
            {format(new Date(appointment.starts_at), "HH:mm")} –{" "}
            {format(new Date(appointment.ends_at), "HH:mm")}
          </span>
          {reason && <span>{reason}</span>}
          <span className="text-muted-foreground">
            <RecordLink href={`/students/${appointment.student_id}`}>
              {appointment.student_name}
            </RecordLink>{" "}
            · Bay {appointment.clinic_bay}
          </span>
        </Section>

        <Section title="Last visit">
          {lastVisit ? (
            <RecordLink href={`/appointments/${lastVisit.id}`}>
              {format(new Date(lastVisit.starts_at), "EEE d MMM yyyy")}
            </RecordLink>
          ) : (
            <span className="text-muted-foreground">No previous visit</span>
          )}
        </Section>

        {history && history.medications.length > 0 && (
          <Section title="Medications">
            {history.medications.map((medication) => (
              <span key={medication.name}>
                {medication.name}
                {medication.dose && <span className="text-muted-foreground"> {medication.dose}</span>}
              </span>
            ))}
          </Section>
        )}
      </CardContent>
    </Card>
  );
}

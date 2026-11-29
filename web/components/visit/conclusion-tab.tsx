"use client";

import { format } from "date-fns";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getStudent,
  signAppointment,
  type Appointment,
  type Grade,
  type Student,
  type Target,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { SUPERVISORS } from "@/lib/visit";

const GRADES: { value: Grade | null; label: string; chosen: string }[] = [
  { value: null, label: "Not assessed", chosen: "bg-muted text-foreground" },
  {
    value: "pass",
    label: "Pass",
    chosen: "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950",
  },
  {
    value: "not_yet",
    label: "Not yet",
    chosen: "bg-amber-400 text-amber-950",
  },
];

/**
 * The end of the visit. A supervisor grades each clinical target the student
 * was assessed on and signs. Each pass adds one to the student's graded
 * passes, which is what decides who is given the next patient.
 */
export function ConclusionTab({
  appointment,
  targets,
  suggested,
  onSigned,
}: {
  appointment: Appointment;
  targets: Target[];
  /** The target the triage call pointed to, marked so it is easy to find. */
  suggested: string | null;
  onSigned: (appointment: Appointment) => void;
}) {
  const [student, setStudent] = useState<Student | null>(null);
  const [grades, setGrades] = useState<Record<string, Grade>>({});
  const [supervisor, setSupervisor] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signed = appointment.signed_at !== null;

  // Reloaded after signing, so the progress shown includes this visit's passes.
  useEffect(() => {
    getStudent(appointment.student_id).then(setStudent, () => setStudent(null));
  }, [appointment.student_id, appointment.signed_at]);

  function sign() {
    if (!supervisor) {
      setError("Choose the supervisor signing the visit off.");
      return;
    }
    setSigning(true);
    setError(null);
    signAppointment(appointment.id, { outcomes: grades, signed_by: supervisor })
      .then(onSigned)
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setSigning(false));
  }

  // A visit that never happened has nothing to assess.
  if (!signed && (appointment.status === "cancelled" || appointment.status === "did_not_attend")) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Nothing to sign</CardTitle>
          <CardDescription>
            {appointment.status === "cancelled"
              ? "This appointment was cancelled, so there is no visit to assess."
              : "The patient did not attend, so there is no visit to assess."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const outcomes = signed ? appointment.outcomes : grades;
  const passes = Object.values(grades).filter((grade) => grade === "pass").length;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Assessment</CardTitle>
          <CardDescription>
            {signed
              ? `What ${appointment.student_name} was assessed on in this visit.`
              : `Grade each clinical target ${appointment.student_name} was assessed on. A pass counts towards their target.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul>
            {targets.map((target) => {
              const grade = outcomes[target.name] ?? null;
              const done = student?.passes[target.name] ?? 0;
              return (
                <li
                  key={target.name}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b py-2.5 last:border-b-0"
                >
                  <div className="flex min-w-40 flex-1 flex-col">
                    <span className="flex items-center gap-2 font-medium">
                      {target.label}
                      {target.name === suggested && <Badge variant="outline">From triage</Badge>}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {student ? `${done} of ${target.minimum} passed` : " "}
                    </span>
                  </div>
                  {signed ? (
                    grade === "pass" ? (
                      <Badge className="bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950">
                        Pass
                      </Badge>
                    ) : grade === "not_yet" ? (
                      <Badge className="bg-amber-400 text-amber-950">Not yet</Badge>
                    ) : (
                      <span className="text-muted-foreground">Not assessed</span>
                    )
                  ) : (
                    <div
                      role="radiogroup"
                      aria-label={`${target.label} grade`}
                      className="flex rounded-full border p-0.5"
                    >
                      {GRADES.map((option) => {
                        const chosen = grade === option.value;
                        return (
                          <button
                            key={option.label}
                            type="button"
                            role="radio"
                            aria-checked={chosen}
                            onClick={() =>
                              setGrades((current) => {
                                const next = { ...current };
                                if (option.value) next[target.name] = option.value;
                                else delete next[target.name];
                                return next;
                              })
                            }
                            className={cn(
                              "rounded-full px-3 py-1 text-xs font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                              chosen ? option.chosen : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sign-off</CardTitle>
          {!signed && (
            <CardDescription>
              Signing marks the visit completed and cannot be undone.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {signed ? (
            <p>
              Signed by <span className="font-medium">{appointment.signed_by}</span> on{" "}
              {format(new Date(appointment.signed_at!), "EEE d MMM yyyy 'at' HH:mm")}.
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-2 sm:max-w-xs">
                <Label htmlFor="supervisor">Supervisor</Label>
                <Select
                  value={supervisor}
                  onValueChange={setSupervisor}
                  items={SUPERVISORS.map((name) => ({ value: name, label: name }))}
                >
                  <SelectTrigger id="supervisor" className="w-full">
                    <SelectValue placeholder="Choose a supervisor" />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPERVISORS.map((name) => (
                      <SelectItem key={name} value={name}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button disabled={signing} onClick={sign}>
                  {signing ? "Signing…" : "Sign visit"}
                </Button>
                <span className="text-sm text-muted-foreground">
                  {passes === 0
                    ? "No passes to record."
                    : `${passes} pass${passes === 1 ? "" : "es"} will be added to ${appointment.student_name}'s targets.`}
                </span>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

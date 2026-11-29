"use client";

import { format } from "date-fns";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";

import { chartFindings } from "@/components/dental-chart";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EarlierSummary } from "@/components/visit/earlier-summary";
import {
  getChart,
  setAppointmentIntake,
  type Appointment,
  type Call,
  type ChartTooth,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { REASONS } from "@/lib/visit";

/**
 * Where a visit starts: why the patient came (from the triage call, then
 * confirmed as one-tap reasons), what is on their chart, and the local model's
 * summary of their earlier visits.
 */
export function SummaryTab({
  appointment,
  call,
  category,
  suggested,
  earlier,
  locked,
  onSaved,
}: {
  appointment: Appointment;
  /** The triage call that brought them in, if there was one. */
  call: Call | null;
  category: string | null;
  /** The reason the triage call points to, offered when none is picked yet. */
  suggested: string | null;
  /** Their visits before this one, newest first. */
  earlier: Appointment[];
  /** The visit is closed, so the reasons cannot be changed. */
  locked: boolean;
  onSaved: (appointment: Appointment) => void;
}) {
  const [teeth, setTeeth] = useState<ChartTooth[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Read fresh each time the tab opens, so it reflects charting done this visit.
  useEffect(() => {
    getChart(appointment.patient_id).then(setTeeth, () => setTeeth([]));
  }, [appointment.patient_id]);

  const { reasons } = appointment;
  // Each tap saves straight away.
  function toggle(reason: string) {
    setError(null);
    setAppointmentIntake(appointment.id, {
      reasons: reasons.includes(reason)
        ? reasons.filter((other) => other !== reason)
        : [...reasons, reason],
      dental_health: appointment.dental_health,
    })
      .then(onSaved)
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }

  const findings = teeth ? chartFindings(teeth) : [];

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Reason for visit
            {category && <Badge variant="secondary">{category}</Badge>}
          </CardTitle>
          {call && (
            <CardDescription>
              From their call on {format(new Date(call.started_at), "d MMM yyyy")}.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {call ? (
            <p>{call.summary}</p>
          ) : (
            <p className="text-muted-foreground">
              No triage call on record. This appointment was booked by staff.
            </p>
          )}

          <div className="flex flex-col gap-2 border-t pt-4">
            <h3 className="font-medium">Reason for attendance</h3>
            {locked ? (
              reasons.length > 0 ? (
                <p>{reasons.join(", ")}</p>
              ) : (
                <p className="text-muted-foreground">None recorded.</p>
              )
            ) : (
              <>
                <p className="text-muted-foreground">
                  {reasons.length === 0 && suggested
                    ? `Tap all that apply. The triage call suggests "${suggested}".`
                    : "Tap all that apply."}
                </p>
                <div className="flex flex-wrap gap-2">
                  {REASONS.map((reason) => {
                    const selected = reasons.includes(reason);
                    return (
                      <button
                        key={reason}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggle(reason)}
                        className={cn(
                          "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border hover:bg-muted",
                          // The suggestion is outlined until something is picked.
                          !selected &&
                            reasons.length === 0 &&
                            reason === suggested &&
                            "border-dashed border-primary",
                        )}
                      >
                        {selected && <Check aria-hidden className="size-3.5" />}
                        {reason}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>On the chart</CardTitle>
        </CardHeader>
        <CardContent>
          {!teeth ? (
            <p className="text-muted-foreground">Loading…</p>
          ) : findings.length === 0 ? (
            <p className="text-muted-foreground">Nothing charted yet. Every tooth is sound.</p>
          ) : (
            <ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
              {findings.map((finding) => (
                <li key={finding.tooth}>{finding.text}</li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <EarlierSummary appointmentId={appointment.id} earlier={earlier} />
    </div>
  );
}

"use client";

import { format } from "date-fns";
import { useState } from "react";

import { StatusBadge } from "@/components/appointment-list";
import { RecordLink } from "@/components/record-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { setAppointmentNotes, type Appointment } from "@/lib/api";

/**
 * The note for this visit, to hand whichever tab is open, with the patient's
 * earlier visits underneath: a link to each, how it went, and its note.
 */
export function NotesPanel({
  appointment,
  earlier,
  locked,
  onSaved,
}: {
  appointment: Appointment;
  /** The visit is closed, so its note can only be read. */
  locked: boolean;
  /** Their visits before this one, newest first. */
  earlier: Appointment[];
  onSaved: (appointment: Appointment) => void;
}) {
  const [notes, setNotes] = useState(appointment.notes);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unsaved = notes.trim() !== appointment.notes;

  function save() {
    setSaving(true);
    setError(null);
    setAppointmentNotes(appointment.id, notes)
      .then((saved) => {
        onSaved(saved);
        setNotes(saved.notes);
        setSavedAt(new Date());
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setSaving(false));
  }

  return (
    <Card className="w-full shrink-0 xl:sticky xl:top-4 xl:w-80">
      <CardHeader>
        <CardTitle>Notes</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {locked ? (
          appointment.notes ? (
            <p className="whitespace-pre-wrap text-sm">{appointment.notes}</p>
          ) : (
            <p className="text-sm text-muted-foreground">No note was written for this visit.</p>
          )
        ) : (
          <>
            <Textarea
              aria-label="Notes for this visit"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={10000}
              className="min-h-56"
              placeholder="Findings, treatment carried out, and the plan for next time."
            />
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex items-center gap-3">
              <Button disabled={saving || !unsaved} onClick={save}>
                {saving ? "Saving…" : "Save note"}
              </Button>
              <span role="status" className="text-sm text-muted-foreground">
                {unsaved ? "Unsaved changes" : savedAt ? `Saved at ${format(savedAt, "HH:mm")}` : ""}
              </span>
            </div>
          </>
        )}

        {earlier.length > 0 && (
          <div className="flex flex-col gap-3 border-t pt-3">
            <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Earlier visits
            </h3>
            {earlier.map((visit) => (
              <div key={visit.id} className="flex flex-col gap-1 text-sm">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <RecordLink href={`/appointments/${visit.id}`}>
                    {format(new Date(visit.starts_at), "EEE d MMM yyyy")}
                  </RecordLink>
                  <StatusBadge status={visit.status} />
                </div>
                <span className="text-muted-foreground">
                  with {visit.student_name}
                  {visit.reasons.length > 0 && ` · ${visit.reasons.join(", ")}`}
                </span>
                {visit.notes && <p className="whitespace-pre-wrap">{visit.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

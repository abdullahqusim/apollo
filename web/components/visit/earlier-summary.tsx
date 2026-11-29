"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { streamEarlierSummary, type Appointment } from "@/lib/api";
import { cn } from "@/lib/utils";

type State =
  | { status: "waiting" | "writing" | "done"; text: string }
  | { status: "error"; message: string };

/**
 * The model answers in three labelled lines. This finds them however it laid
 * them out (it sometimes runs them together), or returns null if it wrote
 * something else, which is then shown as it came.
 */
function sections(text: string) {
  const labels = [...text.matchAll(/(Treatment|To watch|Next):/g)];
  if (labels.length === 0) return null;
  return labels.map((label, index) => {
    const value = text
      .slice(label.index + label[0].length, labels[index + 1]?.index ?? text.length)
      .trim();
    return {
      label: label[1],
      value: value.charAt(0).toUpperCase() + value.slice(1),
      // "None recorded." and "Nothing recorded." are the model's way of saying a line is empty.
      empty: /^(none|nothing) recorded\.?$/i.test(value),
    };
  });
}

/**
 * The patient's earlier visits in three lines, written by the local model from
 * the visit notes and shown as it writes. The notes themselves, with links to
 * each visit, are in the Notes panel.
 */
export function EarlierSummary({
  appointmentId,
  earlier,
}: {
  appointmentId: string;
  /** Their visits before this one, newest first. */
  earlier: Appointment[];
}) {
  const [state, setState] = useState<State>({ status: "waiting", text: "" });
  // Counts the times "Write again" was pressed; each one asks for a fresh summary.
  const [attempt, setAttempt] = useState(0);
  const withNotes = earlier.filter((visit) => visit.notes).length;
  // Changes when a visit is added or a note edited, so the summary is asked for again.
  const source = earlier.map((visit) => `${visit.id}:${visit.notes.length}`).join(",");

  useEffect(() => {
    if (withNotes === 0) return;
    const controller = new AbortController();
    // Started a moment later, so that when React runs effects twice in
    // development the first run is cancelled before it asks for anything.
    const timer = setTimeout(() => {
      let started = false;
      setState({ status: "waiting", text: "" });
      streamEarlierSummary(appointmentId, {
        refresh: attempt > 0,
        signal: controller.signal,
        onText: (text) => {
          started = true;
          setState({ status: "writing", text });
        },
      })
        .then((text) => setState({ status: "done", text }))
        .catch((cause) => {
          if (controller.signal.aborted) return;
          setState({
            status: "error",
            // Cut off part-way: the API drops a summary the model did not finish.
            message: started
              ? "The local model did not finish the summary."
              : cause instanceof Error
                ? cause.message
                : String(cause),
          });
        });
    }, 50);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [appointmentId, source, attempt, withNotes]);

  const text = state.status === "error" ? "" : state.text;
  const parts = sections(text);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Earlier visits</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {earlier.length === 0 ? (
          <p className="text-muted-foreground">This is their first visit.</p>
        ) : withNotes === 0 ? (
          <p className="text-muted-foreground">No notes were written at their earlier visits.</p>
        ) : state.status === "error" ? (
          <>
            <p role="alert" className="text-sm text-destructive">
              {state.message}
            </p>
            <div>
              <Button variant="outline" size="sm" onClick={() => setAttempt((count) => count + 1)}>
                <RefreshCw aria-hidden />
                Try again
              </Button>
            </div>
          </>
        ) : state.status === "waiting" ? (
          <p role="status" className="flex items-center gap-2 text-muted-foreground">
            <Spinner />
            Reading the earlier notes…
          </p>
        ) : (
          <>
            {parts ? (
              <dl className="flex flex-col gap-2">
                {parts.map((part) => (
                  <div key={part.label} className="flex flex-col gap-x-4 sm:flex-row">
                    <dt className="w-24 shrink-0 font-medium">{part.label}</dt>
                    <dd className={cn(part.empty && "text-muted-foreground")}>{part.value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="whitespace-pre-wrap">{text.trim()}</p>
            )}
            {state.status === "done" && (
              <div>
                <Button variant="ghost" size="sm" onClick={() => setAttempt((count) => count + 1)}>
                  <RefreshCw aria-hidden />
                  Write again
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

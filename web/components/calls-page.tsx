"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useCallback, useEffect, useMemo, useState } from "react";

import { DataTable, SortableHeader } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { RecordLink } from "@/components/record-link";
import { Badge } from "@/components/ui/badge";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Message, MessageContent, MessageHeader } from "@/components/ui/message";
import { Spinner } from "@/components/ui/spinner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  API_URL,
  approveCall,
  getCalls,
  getTargets,
  rejectCall,
  type Call,
  type LinkText,
  type Target,
} from "@/lib/api";

const RECEIVED = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Why approving did not text the caller, in words for the clinician. */
const NOT_TEXTED: Partial<Record<LinkText, string>> = {
  disabled: "Texting is switched off, so no link was sent.",
  no_mobile: "The caller gave no UK mobile number and did not call from one, so no link was sent.",
  failed: "The link text could not be sent. Try again.",
};

type Turn = { speaker: "Caller" | "Agent" | null; text: string };

/** Splits a saved transcript ("Caller: ..." and "Agent: ..." lines) into turns. */
function turnsOf(transcript: string): Turn[] {
  const turns: Turn[] = [];
  for (const line of transcript.split("\n")) {
    if (line.trim() === "") continue;
    const labelled = /^(Caller|Agent): (.*)$/.exec(line);
    const last = turns.at(-1);
    if (labelled) {
      turns.push({ speaker: labelled[1] as "Caller" | "Agent", text: labelled[2] });
    } else if (last) {
      // A second paragraph of the same turn.
      last.text += `\n${line}`;
    } else {
      turns.push({ speaker: null, text: line });
    }
  }
  return turns;
}

/** What a row expands to: the call as a message thread, caller on the left, agent on the right. */
function Transcript({ text }: { text: string }) {
  const turns = turnsOf(text);
  if (turns.length === 0) {
    return <p className="py-2 pl-10 text-muted-foreground">No transcript.</p>;
  }
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-2">
      {turns.map((turn, index) => {
        const agent = turn.speaker === "Agent";
        return (
          <Message key={index} align={agent ? "end" : "start"}>
            <MessageContent className="gap-1">
              {turn.speaker && <MessageHeader>{turn.speaker}</MessageHeader>}
              <Bubble variant={agent ? "default" : "muted"}>
                <BubbleContent className="whitespace-pre-wrap">{turn.text}</BubbleContent>
              </Bubble>
            </MessageContent>
          </Message>
        );
      })}
    </div>
  );
}

function Review({
  call,
  busy,
  note,
  onApprove,
  onReject,
}: {
  call: Call;
  busy: boolean;
  note?: string;
  onApprove: () => void;
  onReject: () => void;
}) {
  if (call.rejected_at) {
    return <Badge variant="destructive">Rejected</Badge>;
  }
  if (!call.approved_at) {
    return (
      <div className="flex flex-col items-start gap-1">
        <div className="flex gap-2">
          <Button
            size="sm"
            className="bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/20 dark:bg-emerald-500/20 dark:text-emerald-400 dark:hover:bg-emerald-500/30"
            disabled={busy}
            onClick={onApprove}
          >
            {busy ? "Approving…" : "Approve"}
          </Button>
          <Button size="sm" variant="destructive" disabled={busy} onClick={onReject}>
            Reject
          </Button>
        </div>
        {note && (
          <span role="status" className="max-w-56 text-xs whitespace-normal text-destructive">
            {note}
          </span>
        )}
      </div>
    );
  }
  if (call.patient_id) {
    return <Badge variant="secondary">Registered</Badge>;
  }
  return (
    <div className="flex flex-col items-start gap-1">
      {call.registration_sms_at ? (
        <Badge variant="outline">Link sent, awaiting details</Badge>
      ) : (
        <Button size="sm" variant="outline" disabled={busy} onClick={onApprove}>
          {busy ? "Sending…" : "Send link"}
        </Button>
      )}
      {note && (
        <span role="status" className="max-w-56 text-xs whitespace-normal text-destructive">
          {note}
        </span>
      )}
      {call.registration_url && (
        <a
          href={call.registration_url}
          target="_blank"
          rel="noreferrer"
          className="text-xs text-muted-foreground underline underline-offset-2"
        >
          Open the patient form
        </a>
      )}
    </div>
  );
}

export function CallsPage() {
  const [calls, setCalls] = useState<Call[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [targets, setTargets] = useState<Target[]>([]);
  /** The call waiting for "are you sure?" before it is rejected. */
  const [rejecting, setRejecting] = useState<string | null>(null);

  const load = useCallback(() => {
    getCalls()
      .then((loaded) => {
        setCalls(loaded);
        setError(null);
      })
      .catch(() => setError("Could not reach the API. Is it running on port 8080?"));
  }, []);

  useEffect(() => {
    // Only used for labels, so a failure just leaves the raw names showing.
    getTargets().then(setTargets, () => {});
  }, []);

  // Reload when a call is saved, summarised, approved or its patient registers.
  useEffect(() => {
    load();
    const events = new EventSource(`${API_URL}/events`);
    for (const name of ["call", "triage_done", "triage_error"]) {
      events.addEventListener(name, load);
    }
    return () => events.close();
  }, [load]);

  const approve = useCallback((id: string) => {
    setBusy(id);
    approveCall(id)
      .then(({ call, text }) => {
        setCalls((current) => current?.map((row) => (row.id === id ? call : row)) ?? null);
        setNotes((current) => ({ ...current, [id]: NOT_TEXTED[text] ?? "" }));
      })
      .catch(() => setNotes((current) => ({ ...current, [id]: "Could not approve. Try again." })))
      .finally(() => setBusy(null));
  }, []);

  const reject = useCallback((id: string) => {
    setRejecting(null);
    setBusy(id);
    rejectCall(id)
      .then((call) => {
        setCalls((current) => current?.map((row) => (row.id === id ? call : row)) ?? null);
        setNotes((current) => ({ ...current, [id]: "" }));
      })
      .catch(() => setNotes((current) => ({ ...current, [id]: "Could not reject. Try again." })))
      .finally(() => setBusy(null));
  }, []);

  /** "root_canals" to "Root canals", using the labels the API gives its targets. */
  const categoryLabel = useCallback(
    (category: string) =>
      category === "other"
        ? "Other"
        : (targets.find((target) => target.name === category)?.label ?? category),
    [targets],
  );

  const columns = useMemo<ColumnDef<Call>[]>(
    () => [
      {
        accessorKey: "started_at",
        header: ({ column }) => <SortableHeader column={column} label="Received" />,
        cell: ({ row }) => (
          <span className="whitespace-nowrap">
            {RECEIVED.format(new Date(row.original.started_at))}
          </span>
        ),
      },
      {
        id: "patient",
        accessorFn: (call) => call.patient_name ?? "",
        header: ({ column }) => <SortableHeader column={column} label="Patient" />,
        cell: ({ row }) =>
          row.original.patient_id ? (
            <RecordLink href={`/patients/${row.original.patient_id}`}>
              {row.original.patient_name}
            </RecordLink>
          ) : (
            <span className="text-muted-foreground">Not registered</span>
          ),
      },
      {
        id: "category",
        accessorFn: (call) => (call.category ? categoryLabel(call.category) : ""),
        header: ({ column }) => <SortableHeader column={column} label="Category" />,
        cell: ({ row }) =>
          row.original.category ? (
            <Badge variant={row.original.category === "other" ? "outline" : "secondary"}>
              {categoryLabel(row.original.category)}
            </Badge>
          ) : row.original.summary_state === "pending" ? (
            <Spinner aria-label="Choosing a category" className="text-muted-foreground" />
          ) : (
            <span className="text-muted-foreground">–</span>
          ),
      },
      {
        id: "summary",
        enableSorting: false,
        header: "Summary",
        cell: ({ row }) =>
          row.original.summary ? (
            <span className="block w-[calc(100vw-61rem)] max-w-xl min-w-44 whitespace-normal">
              {row.original.summary}
            </span>
          ) : row.original.summary_state === "pending" ? (
            <span className="flex items-center gap-2 text-muted-foreground">
              <Spinner aria-hidden />
              Summarising…
            </span>
          ) : row.original.summary_state === "failed" ? (
            <span className="text-destructive">Could not summarise</span>
          ) : (
            // A summary was never requested: show the start of the transcript.
            <span className="block w-[calc(100vw-61rem)] max-w-xl min-w-44 truncate text-muted-foreground">
              {row.original.transcript}
            </span>
          ),
      },
      {
        id: "review",
        enableSorting: false,
        header: "Review",
        cell: ({ row }) => (
          <Review
            call={row.original}
            busy={busy === row.original.id}
            note={notes[row.original.id]}
            onApprove={() => approve(row.original.id)}
            onReject={() => setRejecting(row.original.id)}
          />
        ),
      },
    ],
    [approve, busy, categoryLabel, notes],
  );

  return (
    <>
      <PageHeader title="Triage" />
      <div className="flex w-full max-w-screen-2xl flex-1 flex-col gap-4 p-4 pt-0">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {calls && (
          <DataTable
            data={calls}
            columns={columns}
            initialSort={[{ id: "started_at", desc: true }]}
            searchLabel="Search by patient, summary or transcript"
            matches={(call, query) =>
              (call.patient_name ?? "").toLowerCase().includes(query) ||
              (call.summary ?? "").toLowerCase().includes(query) ||
              (call.category ? categoryLabel(call.category) : "").toLowerCase().includes(query) ||
              call.transcript.toLowerCase().includes(query)
            }
            emptyText="No calls yet."
            getRowId={(call) => call.id}
            renderDetail={(call) => <Transcript text={call.transcript} />}
          />
        )}
      </div>

      <AlertDialog open={rejecting !== null} onOpenChange={(open) => !open && setRejecting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reject this call?</AlertDialogTitle>
            <AlertDialogDescription>
              The caller will not be sent the registration form. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => rejecting && reject(rejecting)}
            >
              Reject
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

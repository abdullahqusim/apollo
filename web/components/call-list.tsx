import { RecordLink } from "@/components/record-link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Call } from "@/lib/api";

const STARTED = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Calls, most recent first, with the start of each transcript. */
export function CallList({
  calls,
  showPatient = false,
}: {
  calls: Call[];
  showPatient?: boolean;
}) {
  if (calls.length === 0) {
    return <p className="text-muted-foreground">No calls yet.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Received</TableHead>
          {showPatient && <TableHead>Patient</TableHead>}
          <TableHead>Transcript</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {calls.map((call) => (
          <TableRow key={call.id}>
            <TableCell className="whitespace-nowrap">
              {STARTED.format(new Date(call.started_at))}
            </TableCell>
            {showPatient && (
              <TableCell className="whitespace-nowrap">
                {call.patient_id ? (
                  <RecordLink href={`/patients/${call.patient_id}`}>
                    {call.patient_name}
                  </RecordLink>
                ) : (
                  <span className="text-muted-foreground">Unknown</span>
                )}
              </TableCell>
            )}
            <TableCell className="max-w-0 w-full truncate text-muted-foreground">
              {call.transcript}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

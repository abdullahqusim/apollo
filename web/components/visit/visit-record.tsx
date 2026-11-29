"use client";

import { differenceInMinutes, format } from "date-fns";
import { Lock } from "lucide-react";
import { useEffect, useState } from "react";

import { StatusBadge } from "@/components/appointment-list";
import { DentalChart } from "@/components/dental-chart";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConclusionTab } from "@/components/visit/conclusion-tab";
import { MedicalTab } from "@/components/visit/medical-tab";
import { NotesPanel } from "@/components/visit/notes-panel";
import { PatientPanel } from "@/components/visit/patient-panel";
import { SummaryTab } from "@/components/visit/summary-tab";
import { XraysTab } from "@/components/visit/xrays-tab";
import {
  getAppointment,
  getAppointments,
  getCalls,
  getHistory,
  getPatient,
  getTargets,
  updateAppointment,
  type Appointment,
  type Call,
  type History,
  type Patient,
  type Target,
} from "@/lib/api";
import { REASON_FOR_CATEGORY } from "@/lib/visit";

/** The visit is worked through left to right. */
const TABS = [
  { value: "summary", label: "Summary" },
  { value: "medical", label: "Medical" },
  { value: "chart", label: "Chart" },
  { value: "xrays", label: "X-rays" },
  { value: "conclusion", label: "Conclusion" },
] as const;
type Tab = (typeof TABS)[number]["value"];

/**
 * One visit, laid out like a clinical record: the patient down the left, the
 * visit's steps as tabs in the middle, and the note for it on the right.
 * Opened by clicking an appointment on the schedule.
 */
export function VisitRecord({ id }: { id: string }) {
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [calls, setCalls] = useState<Call[]>([]);
  const [visits, setVisits] = useState<Appointment[]>([]);
  const [targets, setTargets] = useState<Target[]>([]);
  const [tab, setTab] = useState<Tab>("summary");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAppointment(id)
      .then((loaded) => {
        setAppointment(loaded);
        // Everything else hangs off the patient.
        return Promise.all([
          getPatient(loaded.patient_id),
          getHistory(loaded.patient_id),
          getCalls(loaded.patient_id),
          getAppointments({ patientId: loaded.patient_id }),
          getTargets(),
        ]);
      })
      .then(([loadedPatient, loadedHistory, loadedCalls, loadedVisits, loadedTargets]) => {
        setPatient(loadedPatient);
        setHistory(loadedHistory);
        setCalls(loadedCalls);
        setVisits(loadedVisits);
        setTargets(loadedTargets);
      })
      .catch((cause) =>
        setError(cause instanceof Error ? cause.message : "Could not load this appointment."),
      );
  }, [id]);

  /** Changes only the status: the time and everything recorded stay as they are. */
  function setStatus(status: Appointment["status"]) {
    if (!appointment) return;
    setError(null);
    updateAppointment(appointment.id, {
      starts_at: appointment.starts_at,
      duration_minutes: differenceInMinutes(
        new Date(appointment.ends_at),
        new Date(appointment.starts_at),
      ),
      status,
    })
      .then(setAppointment)
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }

  // The call that brought them in: the most recent one with a summary.
  const call = calls.find((candidate) => candidate.summary) ?? null;
  const targetName = call?.category && call.category !== "other" ? call.category : null;
  const category =
    call?.category === "other"
      ? "Other"
      : targetName
        ? (targets.find((target) => target.name === targetName)?.label ?? targetName)
        : null;
  // Their visits before this one, newest first. Cancelled ones never happened.
  const earlier = appointment
    ? visits
        .filter(
          (visit) => visit.status !== "cancelled" && visit.starts_at < appointment.starts_at,
        )
        .sort((a, b) => b.starts_at.localeCompare(a.starts_at))
    : [];
  const lastVisit = earlier[0];
  const reason =
    appointment && appointment.reasons.length > 0 ? appointment.reasons.join(", ") : category;

  // A visit is closed, and its record read-only, once it is signed off or if it
  // never happened. Why, in words, for the banner.
  const closed = !appointment
    ? null
    : appointment.signed_at
      ? `Signed off by ${appointment.signed_by} on ${format(new Date(appointment.signed_at), "d MMM yyyy 'at' HH:mm")}.`
      : appointment.status === "cancelled"
        ? "This appointment was cancelled."
        : appointment.status === "did_not_attend"
          ? "The patient did not attend."
          : null;
  const locked = closed !== null;

  return (
    <>
      <PageHeader
        title={appointment?.patient_name ?? "Appointment"}
        parent={{ href: "/", label: "Schedule" }}
      >
        {appointment && <StatusBadge status={appointment.status} />}
        {/* What can happen next depends on where the visit is. */}
        {appointment?.status === "scheduled" && (
          <>
            <Button variant="outline" onClick={() => setStatus("did_not_attend")}>
              Did not attend
            </Button>
            <Button onClick={() => setStatus("in_progress")}>Patient arrived</Button>
          </>
        )}
        {appointment?.status === "did_not_attend" && (
          <Button variant="outline" onClick={() => setStatus("scheduled")}>
            Undo
          </Button>
        )}
        {appointment && !locked && appointment.status !== "scheduled" && tab !== "conclusion" && (
          <Button onClick={() => setTab("conclusion")}>Sign visit</Button>
        )}
      </PageHeader>

      {error && (
        <p role="alert" className="px-4 pb-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {appointment && (
        <div className="flex w-full flex-1 flex-col gap-4 p-4 pt-0 xl:flex-row xl:items-start">
          <PatientPanel
            appointment={appointment}
            patient={patient}
            history={history}
            reason={reason}
            lastVisit={lastVisit ?? null}
          />

          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)} className="gap-4">
              <div className="overflow-x-auto">
                <TabsList>
                  {TABS.map((option) => (
                    <TabsTrigger key={option.value} value={option.value}>
                      {option.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>

              {closed && (
                <p
                  role="status"
                  className="flex items-center gap-2 rounded-3xl bg-muted px-4 py-3 text-sm text-muted-foreground"
                >
                  <Lock aria-hidden className="size-4 shrink-0" />
                  {closed} This record is read-only.
                </p>
              )}

              <TabsContent value="summary">
                <SummaryTab
                  appointment={appointment}
                  call={call}
                  category={category}
                  suggested={targetName ? (REASON_FOR_CATEGORY[targetName] ?? null) : null}
                  earlier={earlier}
                  locked={locked}
                  onSaved={setAppointment}
                />
              </TabsContent>
              <TabsContent value="medical">
                {history ? (
                  <MedicalTab
                    appointment={appointment}
                    history={history}
                    locked={locked}
                    onChange={setHistory}
                    onSaved={setAppointment}
                  />
                ) : (
                  <p className="text-muted-foreground">Loading…</p>
                )}
              </TabsContent>
              <TabsContent value="chart">
                <Card>
                  <CardHeader>
                    <CardTitle>Chart</CardTitle>
                    {!locked && (
                      <CardDescription>Click a tooth to record what you find.</CardDescription>
                    )}
                  </CardHeader>
                  <CardContent>
                    <DentalChart patientId={appointment.patient_id} readOnly={locked} />
                  </CardContent>
                </Card>
              </TabsContent>
              <TabsContent value="xrays">
                <XraysTab appointment={appointment} locked={locked} />
              </TabsContent>
              <TabsContent value="conclusion">
                <ConclusionTab
                  appointment={appointment}
                  targets={targets}
                  suggested={targetName}
                  onSigned={setAppointment}
                />
              </TabsContent>
            </Tabs>
          </div>

          <NotesPanel
            appointment={appointment}
            earlier={earlier}
            locked={locked}
            onSaved={setAppointment}
          />
        </div>
      )}
    </>
  );
}

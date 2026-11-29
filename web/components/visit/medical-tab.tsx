"use client";

import { Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  setAppointmentIntake,
  setHistory,
  type Appointment,
  type History,
} from "@/lib/api";
import { DENTAL_HEALTH } from "@/lib/visit";

const SEVERITIES = [
  { value: "low", label: "Low" },
  { value: "moderate", label: "Moderate" },
  { value: "high", label: "High" },
] as const;

/** One row of a list, with a button to take it off unless the visit is closed. */
function Row({
  label,
  onRemove,
  children,
}: {
  /** What is being removed, for the button's name. */
  label: string;
  /** Left out when the list cannot be changed. */
  onRemove?: () => void;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 border-b py-2 last:border-b-0">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">{children}</div>
      {onRemove && (
        <Button variant="ghost" size="icon-sm" aria-label={`Remove ${label}`} onClick={onRemove}>
          <X aria-hidden />
        </Button>
      )}
    </li>
  );
}

/**
 * The patient's medical background: allergies, medical history and medications
 * (which belong to the patient), and how they look after their teeth as they
 * describe it at this visit. Every change saves straight away. With `locked`,
 * it is all read-only.
 */
export function MedicalTab({
  appointment,
  history,
  locked,
  onChange,
  onSaved,
}: {
  appointment: Appointment;
  history: History;
  locked: boolean;
  onChange: (history: History) => void;
  onSaved: (appointment: Appointment) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const patientId = appointment.patient_id;
  const answers = appointment.dental_health;

  function answer(question: string, value: string) {
    setError(null);
    setAppointmentIntake(appointment.id, {
      reasons: appointment.reasons,
      dental_health: { ...answers, [question]: value },
    })
      .then(onSaved)
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }

  function save(next: History) {
    setError(null);
    setHistory(patientId, next)
      .then(onChange)
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }

  /** Reads a small "add" form, saves if it has a name, and clears it. */
  function add(event: FormEvent<HTMLFormElement>, build: (field: (name: string) => string) => History) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    if (!field("name")) return;
    save(build(field));
    form.reset();
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Allergies</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {history.allergies.length === 0 ? (
            <p className="text-muted-foreground">None recorded.</p>
          ) : (
            <ul>
              {history.allergies.map((allergy, index) => (
                <Row
                  key={`${allergy.substance}-${index}`}
                  label={allergy.substance}
                  onRemove={
                      locked
                        ? undefined
                        : () =>
                            save({ ...history, allergies: history.allergies.filter((_, at) => at !== index) })
                  }
                >
                  <span className="font-medium">{allergy.substance}</span>
                  {allergy.reaction && <span className="text-muted-foreground">{allergy.reaction}</span>}
                  <Badge variant={allergy.severity === "high" ? "destructive" : "secondary"}>
                    {SEVERITIES.find((severity) => severity.value === allergy.severity)?.label} severity
                  </Badge>
                </Row>
              ))}
            </ul>
          )}
          {!locked && (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(event) =>
                add(event, (field) => ({
                  ...history,
                  allergies: [
                    ...history.allergies,
                    {
                      substance: field("name"),
                      reaction: field("reaction"),
                      severity: (field("severity") || "low") as History["allergies"][number]["severity"],
                    },
                  ],
                }))
              }
            >
              <Input name="name" aria-label="Allergy" placeholder="Allergy, e.g. Penicillin" className="min-w-40 flex-1" maxLength={200} />
              <Input name="reaction" aria-label="Reaction" placeholder="Reaction, e.g. Rash" className="min-w-32 flex-1" maxLength={200} />
              <Select name="severity" defaultValue="low" items={SEVERITIES}>
                <SelectTrigger aria-label="Severity" className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SEVERITIES.map((severity) => (
                    <SelectItem key={severity.value} value={severity.value}>
                      {severity.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="submit" variant="outline">
                <Plus aria-hidden />
                Add
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Medical history</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {history.medical_history.length === 0 ? (
            <p className="text-muted-foreground">None recorded.</p>
          ) : (
            <ul>
              {history.medical_history.map((condition, index) => (
                <Row
                  key={`${condition.name}-${index}`}
                  label={condition.name}
                  onRemove={
                      locked
                        ? undefined
                        : () =>
                            save({
                      ...history,
                      medical_history: history.medical_history.filter((_, at) => at !== index),
                    })
                  }
                >
                  <span className="font-medium">{condition.name}</span>
                  {condition.note && <span className="text-muted-foreground">{condition.note}</span>}
                </Row>
              ))}
            </ul>
          )}
          {!locked && (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(event) =>
                add(event, (field) => ({
                  ...history,
                  medical_history: [
                    ...history.medical_history,
                    { name: field("name"), note: field("note") },
                  ],
                }))
              }
            >
              <Input name="name" aria-label="Condition" placeholder="Condition, e.g. Asthma" className="min-w-40 flex-1" maxLength={200} />
              <Input name="note" aria-label="Note" placeholder="Note (optional)" className="min-w-32 flex-1" maxLength={200} />
              <Button type="submit" variant="outline">
                <Plus aria-hidden />
                Add
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Medications</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {history.medications.length === 0 ? (
            <p className="text-muted-foreground">None recorded.</p>
          ) : (
            <ul>
              {history.medications.map((medication, index) => (
                <Row
                  key={`${medication.name}-${index}`}
                  label={medication.name}
                  onRemove={
                      locked
                        ? undefined
                        : () =>
                            save({
                      ...history,
                      medications: history.medications.filter((_, at) => at !== index),
                    })
                  }
                >
                  <span className="font-medium">{medication.name}</span>
                  {medication.dose && <span className="text-muted-foreground">{medication.dose}</span>}
                </Row>
              ))}
            </ul>
          )}
          {!locked && (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(event) =>
                add(event, (field) => ({
                  ...history,
                  medications: [...history.medications, { name: field("name"), dose: field("dose") }],
                }))
              }
            >
              <Input name="name" aria-label="Medication" placeholder="Medication, e.g. Salbutamol" className="min-w-40 flex-1" maxLength={200} />
              <Input name="dose" aria-label="Dose" placeholder="Dose (optional)" className="min-w-32 flex-1" maxLength={200} />
              <Button type="submit" variant="outline">
                <Plus aria-hidden />
                Add
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Dental health</CardTitle>
          <CardDescription>As the patient describes it at this visit.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {DENTAL_HEALTH.map(({ question, answers: options }) => (
              <div key={question} className="flex flex-col gap-1.5">
                <dt id={`question-${question}`} className="text-muted-foreground">
                  {question}
                </dt>
                <dd>
                  {locked ? (
                    (answers[question] ?? <span className="text-muted-foreground">Not asked</span>)
                  ) : (
                    <Select
                      value={answers[question] ?? null}
                      onValueChange={(value) => value && answer(question, value)}
                      items={options.map((option) => ({ value: option, label: option }))}
                    >
                      <SelectTrigger aria-labelledby={`question-${question}`} className="w-full">
                        <SelectValue placeholder="Not asked" />
                      </SelectTrigger>
                      <SelectContent>
                        {options.map((option) => (
                          <SelectItem key={option} value={option}>
                            {option}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}

import type { Sex } from "@/lib/sex";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

/** Mirrors `AppEvent` in api/src/events.rs. */
export type AppEvent =
  | { type: "call"; call_id: string; kind: string; detail: string }
  | { type: "triage_thinking"; call_id: string; delta: string }
  | { type: "triage_field"; call_id: string; key: string; value: string }
  | { type: "triage_done"; call_id: string }
  | { type: "triage_error"; call_id: string; message: string };

export const EVENT_TYPES: AppEvent["type"][] = [
  "call",
  "triage_thinking",
  "triage_field",
  "triage_done",
  "triage_error",
];

export type Target = {
  name: string;
  label: string;
  minimum: number;
  triageable: boolean;
};

export type Student = {
  /** University student number. */
  id: number;
  name: string;
  /** Bay number, 1 to 50. */
  clinic_bay: number;
  year: number;
  /** Graded passes per target name. A missing target means 0. */
  passes: Record<string, number>;
  focus: string[];
};

export type NewStudent = Omit<Student, "passes">;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, init);
  if (!response.ok) {
    throw new Error((await response.text()) || `API returned ${response.status}`);
  }
  // 204 No Content has no body to parse.
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export type StudentEdit = Pick<Student, "name" | "clinic_bay" | "year" | "focus">;

export const getTargets = () => request<Target[]>("/targets");
export const getStudents = () => request<Student[]>("/students");
export const getStudent = (id: number) => request<Student>(`/students/${id}`);
export const createStudent = (student: NewStudent) =>
  request<Student>("/students", json("POST", student));
export const updateStudent = (id: number, edit: StudentEdit) =>
  request<Student>(`/students/${id}`, json("PUT", edit));
export const deleteStudent = (id: number) =>
  request<void>(`/students/${id}`, { method: "DELETE" });

export type Patient = {
  id: string;
  name: string;
  /** ISO date, e.g. "1990-04-23". */
  date_of_birth: string;
  sex: Sex;
  phone: string;
  email: string | null;
  address: string;
  /** Weekdays the patient can attend, e.g. "mon". */
  availability: string[];
  /** ID of the student this patient is assigned to, or null. */
  student_id: number | null;
  /** ISO timestamp of when the patient was added. */
  created_at: string;
};

export type PatientFields = Omit<Patient, "id" | "created_at">;

export const getPatients = () => request<Patient[]>("/patients");
export const getPatient = (id: string) => request<Patient>(`/patients/${id}`);
export const createPatient = (fields: PatientFields) =>
  request<Patient>("/patients", json("POST", fields));
export const updatePatient = (id: string, fields: PatientFields) =>
  request<Patient>(`/patients/${id}`, json("PUT", fields));
export const deletePatient = (id: string) =>
  request<void>(`/patients/${id}`, { method: "DELETE" });

export type Appointment = {
  id: string;
  patient_id: string;
  patient_name: string;
  student_id: number;
  student_name: string;
  /** Bay number, 1 to 50. */
  clinic_bay: number;
  /** ISO timestamps. */
  starts_at: string;
  ends_at: string;
  status: "scheduled" | "in_progress" | "completed" | "did_not_attend" | "cancelled";
  /** What the student wrote up for this visit. */
  notes: string;
  /** Why the patient came, as picked at intake. */
  reasons: string[];
  /** Their answers about their dental health, question to answer. */
  dental_health: Record<string, string>;
  /** Each clinical target assessed in the visit, by target name. */
  outcomes: Record<string, Grade>;
  /** The supervisor who signed the visit off, once one has. */
  signed_by: string | null;
  /** ISO timestamp. */
  signed_at: string | null;
};

/** How a supervisor graded one clinical target in a visit. */
export type Grade = "pass" | "not_yet";

export type AppointmentFilter = {
  from?: Date;
  to?: Date;
  studentId?: number;
  patientId?: string;
};

export function getAppointments(filter: AppointmentFilter = {}) {
  const query = new URLSearchParams();
  if (filter.from) query.set("from", filter.from.toISOString());
  if (filter.to) query.set("to", filter.to.toISOString());
  if (filter.studentId !== undefined) query.set("student_id", String(filter.studentId));
  if (filter.patientId) query.set("patient_id", filter.patientId);
  return request<Appointment[]>(`/appointments?${query}`);
}

export const createAppointment = (body: {
  patient_id: string;
  starts_at: string;
  duration_minutes: number;
}) => request<Appointment>("/appointments", json("POST", body));

export const getAppointment = (id: string) => request<Appointment>(`/appointments/${id}`);

/** Saves the write-up for a visit, leaving its time and status alone. */
export const setAppointmentNotes = (id: string, notes: string) =>
  request<Appointment>(`/appointments/${id}/notes`, json("PUT", { notes }));

export const setAppointmentIntake = (
  id: string,
  intake: { reasons: string[]; dental_health: Record<string, string> },
) => request<Appointment>(`/appointments/${id}/intake`, json("PUT", intake));

/**
 * A supervisor signs the visit off. Every target graded "pass" adds one to the
 * student's graded passes. A visit can be signed once.
 */
export const signAppointment = (
  id: string,
  body: { outcomes: Record<string, Grade>; signed_by: string },
) => request<Appointment>(`/appointments/${id}/sign`, json("POST", body));

/** A patient's clinical background. */
export type History = {
  allergies: { substance: string; reaction: string; severity: "low" | "moderate" | "high" }[];
  medical_history: { name: string; note: string }[];
  medications: { name: string; dose: string }[];
};

export const getHistory = (patientId: string) =>
  request<History>(`/patients/${patientId}/history`);
/** Replaces all three lists. */
export const setHistory = (patientId: string, history: History) =>
  request<History>(`/patients/${patientId}/history`, json("PUT", history));

/**
 * The local model's summary of a patient's visits before this appointment. It is
 * written as it is read: `onText` is called with everything so far each time
 * more arrives, and the whole text is returned at the end. Empty when there is
 * nothing to summarise. `refresh` has it written again.
 */
export async function streamEarlierSummary(
  appointmentId: string,
  options: { refresh?: boolean; signal?: AbortSignal; onText: (soFar: string) => void },
) {
  const response = await fetch(
    `${API_URL}/appointments/${appointmentId}/summary${options.refresh ? "?refresh=true" : ""}`,
    { signal: options.signal },
  );
  if (!response.ok) {
    throw new Error((await response.text()) || `API returned ${response.status}`);
  }
  let text = "";
  if (response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      options.onText(text);
    }
  }
  return text;
}

/** An X-ray attached to a patient. The image itself is at `xrayImageUrl(id)`. */
export type Xray = {
  id: string;
  patient_id: string;
  /** The visit it was added in, if that appointment still exists. */
  appointment_id: string | null;
  kind: "bitewing" | "periapical" | "panoramic" | "occlusal" | "other";
  note: string;
  /** What the detection model marked: null until it has been run, empty when it found nothing. */
  findings: XrayFinding[] | null;
  /** ISO timestamp. */
  created_at: string;
};

/**
 * One area the detection model marked on an X-ray. The box is in fractions of
 * the image's width and height, measured from the top-left corner.
 */
export type XrayFinding = {
  label: "caries" | "periapical_lesion" | "impacted_tooth";
  /** 0 to 1. */
  confidence: number;
  x: number;
  y: number;
  w: number;
  h: number;
};

export const getXrays = (patientId: string) => request<Xray[]>(`/patients/${patientId}/xrays`);
export const xrayImageUrl = (id: string) => `${API_URL}/xrays/${id}/image`;
export const deleteXray = (id: string) => request<void>(`/xrays/${id}`, { method: "DELETE" });
/** Runs the detection model on a panoramic X-ray and stores what it marked. */
export const analyseXray = (id: string) =>
  request<Xray>(`/xrays/${id}/analyse`, { method: "POST" });

/** Uploads an image file as an X-ray. The file is the request body. */
export function uploadXray(
  patientId: string,
  file: File,
  details: { kind: Xray["kind"]; note: string; appointmentId: string },
) {
  const query = new URLSearchParams({
    kind: details.kind,
    note: details.note,
    appointment_id: details.appointmentId,
  });
  return request<Xray>(`/patients/${patientId}/xrays?${query}`, {
    method: "POST",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
}

/** What a tooth can be recorded as. "sound" means nothing is recorded against it. */
export type ToothCondition =
  | "sound"
  | "decay"
  | "filled"
  | "crown"
  | "root_treated"
  | "to_extract"
  | "missing";

/** One tooth on a patient's chart that is not sound. `tooth` is its FDI number, e.g. 16. */
export type ChartTooth = {
  tooth: number;
  condition: Exclude<ToothCondition, "sound">;
  note: string;
  /** ISO timestamp. */
  updated_at: string;
};

export const getChart = (patientId: string) =>
  request<ChartTooth[]>(`/patients/${patientId}/chart`);

/** Records a tooth's condition ("sound" clears it) and answers with the whole chart. */
export const setTooth = (
  patientId: string,
  tooth: number,
  condition: ToothCondition,
  note: string,
) =>
  request<ChartTooth[]>(`/patients/${patientId}/chart/${tooth}`, json("PUT", { condition, note }));

export const updateAppointment = (
  id: string,
  body: { starts_at: string; duration_minutes: number; status: Appointment["status"] },
) => request<Appointment>(`/appointments/${id}`, json("PUT", body));

export type Call = {
  id: string;
  patient_id: string | null;
  patient_name: string | null;
  transcript: string;
  status: string;
  /** ISO timestamp. */
  started_at: string;
  /** Written by the local model; null until it has finished. */
  /** A clinical target name (see getTargets), or "other". */
  category: string | null;
  summary: string | null;
  /** "none" means a summary was never requested; "pending" means the model is working. */
  summary_state: "none" | "pending" | "done" | "failed";
  /** When a clinician approved the call. */
  approved_at: string | null;
  /** When a clinician rejected the call. Never set together with approved_at. */
  rejected_at: string | null;
  /** When the registration link was texted to the caller. */
  registration_sms_at: string | null;
  /** The form the caller fills in to create their patient record. */
  registration_url: string | null;
};

/** What happened to the registration link text when a call was approved. */
export type LinkText =
  | "sent"
  | "already_sent"
  | "not_needed"
  | "disabled"
  | "no_mobile"
  | "failed";

export const approveCall = (id: string) =>
  request<{ call: Call; text: LinkText }>(`/calls/${id}/approve`, { method: "POST" });

export const rejectCall = (id: string) =>
  request<Call>(`/calls/${id}/reject`, { method: "POST" });

export const getCalls = (patientId?: string) =>
  request<Call[]>(patientId ? `/calls?patient_id=${patientId}` : "/calls");

export type Message = {
  id: string;
  patient_id: string;
  /** "outbound" is staff to patient; "inbound" is patient to staff. */
  direction: "outbound" | "inbound";
  body: string;
  /** ISO timestamp. */
  created_at: string;
};

export const getMessages = (patientId: string) =>
  request<Message[]>(`/patients/${patientId}/messages`);
export const sendMessage = (patientId: string, body: string) =>
  request<Message>(`/patients/${patientId}/messages`, json("POST", { body }));

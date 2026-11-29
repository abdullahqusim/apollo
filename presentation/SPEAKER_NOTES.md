# Apollo · Speaker Notes

Brief cues per slide to review beforehand (keep closed during the talk).

---

## 01 · Apollo
- Introduce the team and **Apollo: filling the gaps in dental care**.
- One-sentence hook: *"Apollo is a local-first, AI-powered appointment management platform for university dental clinics."*

## 02 · Motivation
- Let the quote land for a beat: *"There are people suffering right now that don't have to be."*
- Real university dental clinics have patients waiting years while students sit idle waiting for procedures they need to graduate.
- Apollo fixes long patient waitlists and empty student chairs by taking patient calls 24/7 and booking them with the right student.

## 03 · The Paradox
- Not a shortage of care, a scheduling and triage bottleneck hitting all 3 sides:
  - **Patients:** stuck on paper forms and 2+ year waits.
  - **Student dentists:** empty chairs and stalled competency targets required to qualify.
  - **Reception:** buried in manual intake calls and matching.
- Apollo fixes this for clinical learning and patient access at the same time.

## 04 · 01 Call
- Patient calls the 24/7 clinic line at any hour, no app or account needed.
- Voice agent asks what's wrong and takes a mobile number to text.
- Emphasise: it **never takes personal info** on the call.

## 05 · 02 Triage
- Transcript lands locally; **gpt-oss:20b** (Ollama) writes a short summary and picks 1 of 7 categories.
- **Human-in-the-loop:** nothing goes out automatically. Reception/clinician inspects the reasoning and clicks **Approve** or **Deny**.

## 06 · 03 Match
- Point out we intentionally used **plain deterministic rules, not an LLM**, to assign the student.
- Priority: students focused on that procedure with the most graded passes still left to qualify.
- Every match has a readable, auditable reason.

## 07 · 04 Schedule
- Approved caller gets a text link, registers, and picks a free slot in that student's diary.
- Appointment lands straight in Apollo, where reception can move or edit it freely.
- **Closed loop:** after the visit, supervisor grades update who gets the next patient.

## 08 · Off the Grid
- Be upfront about the cloud boundary: **only the phone call** touches Twilio and ElevenLabs.
- Everything sensitive stays **on-device**: Rust/Axum API, Ollama (`gpt-oss:20b`), Postgres records, and the Apollo staff app.

## 09 · Now the Real Thing (Live Demo)
- Pause and switch to the live Apollo app.
- Walk through: live call landing on triage → local summary appearing → clicking Approve → patient link & diary sync.

## 10 · Privacy & Local-First
- Quick recap of why clinics can actually trust this:
  - Inference and storage stay on hospital hardware.
  - PII stays out of summaries; outbound texts contain zero symptoms.
  - Transcripts are treated as untrusted input and schema-checked in code.
  - No clinical advice or diagnosis; a human signs off every call.

## 11 · AI Architecture
- Directly address the **AI on Campus** technical angle:
  - **Specialised roles:** voice agent + local triage model + deterministic allocation engine.
  - **HITL checkpoints:** hard pause so clinicians inspect reasoning before action.
  - **Guardrails in code:** Rust API enforces strict output fields against prompt injection.
  - **Structured state:** Postgres tracks student competency progress and streams live events.

## 12 · Roadmap (X-Ray Reveal + Quick Demo)
- Zoom out: Apollo is a central local CRM that grows via modular AI plugins.
- Already built: **Apollo Core** and **Clinical Notes**.
- **Reveal:** **AI X-Ray Analysis** proof of concept, surfacing radiograph findings straight inside the patient profile *(switch for quick X-Ray demo here)*.
- Coming next: **Recall & Follow-up** and a **Cohort Tracker** for school-wide competency analytics.

## 13 · Apollo (Closing)
- One-line wrap: *"Apollo, filling the gaps in dental care."*
- Open the floor for questions.

## 14 · System Overview (Optional Q&A Backdrop)
- Tap right during Q&A to leave the full-screen visual architecture blueprint up on screen while answering technical questions (no need to narrate it).

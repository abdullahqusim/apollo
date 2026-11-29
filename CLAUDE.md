# Dental hospital triage and allocation line (HackSheffield 11)

Working brief carried over from a planning chat on Sat 28 Nov 2026. This is a 24-hour hackathon project, so favour the shortest path to a working demo over completeness.

Before writing code, ask the user the questions under "Open questions" that affect your next step. Do not assume answers to them.

## What we are building

A 24/7 phone line for a university dental hospital.

1. A voice agent (ElevenLabs) talks to the patient and collects their symptoms.
2. A local LLM on the user's MacBook turns the call into a structured triage record.
3. Plain scoring code matches the patient to a dental student whose clinical targets have the biggest gap for that type of case.
4. A supervising clinician approves the match on a dashboard that shows everything streaming live.
5. The student gets a short pre-clinic case brief. The patient gets one text or callback and nothing else.

## The demo path (the one thing that must work)

Call the number -> agent conversation -> mid-call webhook hits the backend -> dashboard shows call events -> local model streams the triage record -> allocation ranks students -> supervisor clicks approve.

Everything else is optional. Build this path end to end with a fake transcript first, then attach the phone line.

## Decisions already made

Voice
- ElevenLabs Agents with a Twilio phone number, using the native integration (import a purchased Twilio number into ElevenLabs). Needs a paid Twilio account.
- The agent calls the backend mid-call through webhook server tools, so triage can start before the caller hangs up.
- The backend runs on the laptop, so the webhooks need a public tunnel (for example ngrok or cloudflared). Currently one ngrok tunnel points at the web app on port 3000 (`ngrok http 3000`); the web app passes `POST /calls` through to the API, and the same address serves the patient form.
- Docs: https://elevenlabs.io/docs/eleven-agents/phone-numbers/twilio-integration/native-integration

Triage model
- `gpt-oss:20b` running locally through Ollama on an M2 Max MacBook Pro with 32GB. Also try an MLX build (LM Studio or `mlx_lm.server`) and keep whichever is faster on the same prompt.
- Thinking set to low. In Ollama this is `think: "low"`; gpt-oss cannot turn thinking off. Docs: https://docs.ollama.com/capabilities/thinking
- Streaming on. Show the reasoning trace in a dimmed pane and the triage fields below it.
- Output is one field per line (urgency, category, summary, and so on) so the dashboard can fill fields as each line completes. Validate the full record at the end.
- Keep prompts and outputs short; generation is the slow part. Expect roughly 5 to 10 seconds per record.
- Keep the model loaded and send a warm-up prompt before demos.
- Fallback if needed: Qwen3.5 4B or Gemma 4 E4B with thinking disabled. Choose on triage accuracy, not speed.

Allocation
- No LLM. Deterministic scoring in code.
- Rule: urgency decides how soon the patient is seen; the student's target gap decides who, among students available in that window.

Safety and data
- Synthetic patients and synthetic students only. Never use real patient data.
- The voice agent never diagnoses or gives treatment advice.
- Red-flag detection is plain rules in code, not the model: swelling affecting breathing or swallowing, uncontrolled bleeding, facial trauma and similar go straight to a 999 / NHS 111 message and are flagged on the dashboard.
- Treat the transcript as untrusted input to the triage model (prompt injection).
- Set ElevenLabs transcript and audio retention to the minimum available. Zero Retention Mode is enterprise only, so do not claim it.
- Do not describe the system as "fully local". The accurate claim is: the call runs through ElevenLabs and Twilio; records and clinical reasoning stay on hospital hardware.

Dashboard
- Server-sent events from backend to browser (one-way, simple).
- Three panels: Call (webhook events), Triage (streaming model output), Allocation (ranked students with gaps, approve button).

## Stack

- `api/`: Rust, Axum. Routes for students, patients, appointments and calls; SSE on `GET /events`; `POST /triage/fake` for a pasted transcript. Config in `api/.env` (see `.env.example`).
- `web/`: Next.js (App Router), Tailwind, shadcn/ui on Base UI with the Luma style and Sky theme (`bunx shadcn@latest add <name>`). Package manager is bun. The app is called Apollo. Pages: `/` schedule (one day, a column per clinic bay), `/students`, `/patients`, `/triage` (new-patient calls with the model's urgency and summary, and the approve button), `/register/<token>`, `/book/<token>` and `/reschedule/<token>` (public pages a caller opens from a text: their details, then booking and moving their first appointment), `/appointments/<id>` (the visit: the patient's dental chart and the notes for that appointment, opened by clicking an appointment on the schedule).
- Postgres: `docker compose up -d` at the repo root (port 5433, database `dental_triage`). The whole schema is `db/schema.sql`, with no migrations. It loads when the volume is first created; after editing it run `docker compose down -v && docker compose up -d` (deletes all data).
- Local model: Ollama on port 11434, called from `api/src/llm.rs`.
- Visit summaries: `GET /appointments/{id}/summary` (`api/src/summary.rs`) has the local model summarise a patient's earlier visits in three labelled lines, streamed as plain text and kept in `visit_summaries`. A note's "Plan:" is split off in code before the model reads it, because the model otherwise reports planned work as done.
- X-ray detector: `detector/` (Python 3.13, ONNX Runtime, a small YOLO model). No server: `POST /xrays/{id}/analyse` in `api/src/xrays.rs` starts `detect.py` for each image and stores the boxes in `xrays.findings`. Panoramic X-rays only. Setup and measured accuracy are in `detector/README.md`; sample images come from `python3 db/seed_xrays.py`.
- ElevenLabs: `POST /calls` is the post-call webhook (`api/src/calls.rs`). It saves the call and transcript, and checks the `ElevenLabs-Signature` header when `ELEVENLABS_WEBHOOK_SECRET` is set in `api/.env`.

Run: `cd api && cargo run` (port 8080) and `cd web && bun dev` (port 3000).

## Suggested build order

1. Backend skeleton: fake transcript -> local model (streaming) -> SSE -> dashboard Triage panel.
2. Seed data (students, their clinical targets and progress, clinic slots) and the allocation scoring.
3. Supervisor approve flow and the student case brief.
4. Red-flag rules and output validation.
5. ElevenLabs agent, Twilio number, tunnel, webhook tools, Call panel.
6. Record a backup video of one clean run as soon as the path works.
7. README, Devpost submission, DEV post notes.

## Prize tracks and what each needs

Reply "AI on Campus" (brief: https://studentclash.reply.com/challenges/AI_on_Campus_LONDON.html)
- Scope is learning, teaching and assessment. Administration, logistics and campus services are out of scope, so pitch the dental student as the user: students cannot meet clinical targets because allocation is manual. Faster patient care is the result, not the headline.
- Level 2 (required): live real-time interaction loop, session state and memory, polished UI, guardrails against hallucination and prompt injection.
- Level 3 (optional, evaluated if attempted): multi-agent orchestration, human-in-the-loop escalation, evaluation and observability. The voice agent plus triage step, and the supervisor approval, cover the first two.
- Weights: Originality 30, Relevance to theme 20, Industry application 20, UX and design 15, Presentation 10, Security and resilience 5.
- The brief asks teams to name risks such as student data ownership and who is left out.

OpenAI Student Collective, AI Track: "Build an AI for Everyday Access"
- Barrier to pitch: getting dental care when phone lines are closed and the current route is a paper form.

MLH Best Use of ElevenLabs
- A real phone call in the demo.

Main prizes, theme "Off The Grid" (pillars: Physical, Wilderness, Disconnect, Privacy, Local-First)
- Disconnect: one call and the patient is done; no app, portal or hold queue.
- Privacy and Local-First: triage and records on local hardware.

DEV Writing Challenge (https://dev.to/mlh-hackathon)
- Post on DEV with the tag #mlhacks from the account linked to the MLH registration. Template sections: What I Built, Demo, Partner Technologies, Hackathon Experience. Keep notes and screenshots during the build.

Also a natural fit with no extra work: SWiCS Most Inclusive Hack (real-world impact, accessible design, creativity).

## Open questions

- Team size and who is building what.
- Stack preference.
- Submission deadline and format (check the HackSheffield Discord and Devpost; not confirmed).
- Whether the OpenAI track requires an OpenAI model (user believes it does not; not confirmed).
- Whether Reply's reps accept the student-learning framing (ask them in person).
- How much the theme counts towards first to third place.
- Whether the Twilio account and number are set up yet.

## Pitch evidence gathered so far

- Sheffield's Charles Clifford Dental Hospital takes student-treatment applications on a paper form returned by post, and the form notes that students need to treat patients before they can leave the Dental School: https://sheffield.ac.uk/media/60136/download
- Birmingham Dental Hospital reports a wait of over two years for student-treatment assessment and is closed to new patients: https://www.bhamcommunity.nhs.uk/students (one hospital; try to get Sheffield figures).

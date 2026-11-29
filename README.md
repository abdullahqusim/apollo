# Apollo: dental hospital triage and allocation line

## From call to patient record

1. ElevenLabs posts the finished call to `POST /calls`. The call is saved and the caller gets the confirmation text below.
2. The local model writes a short summary with no personal details, picks a category (one of the clinical targets a call can be triaged towards, or "other"), and pulls out the contact number the caller gave. All three are saved on the call.
3. A clinician reads the summary on the Triage page (`/triage`) and clicks **Approve** (`POST /calls/{id}/approve`).
   Or they click **Reject** (`POST /calls/{id}/reject`), which ends it there: the caller is not texted. A call is approved or rejected, never both.
4. The caller is texted a link to `/register/<token>` on the web app. The link is texted once; if the text fails, the button becomes **Send link**.
5. The caller fills in the form (the phone number must be a UK mobile), which creates their patient record, links it to the call, and assigns them to a student (see below).
6. The page goes straight on to `/book/<token>`, where they choose their first appointment with their student (see "Booking").
7. Booking sends the third text, to the number they entered on the form: who the appointment is with, its day and time, and a link to `/reschedule/<token>`.

A patient who registers but leaves before booking can get back to the booking page from the link in the second text. A patient with no student to book with is instead texted "You're now registered… our care team will contact you" when they register.

The phone line is for new patients only, so a call is never matched to an existing patient. A call gets a patient only when its caller completes the form. Nothing is approved automatically.

The form is a page of the web app, and its server passes the details on to the API, so a patient's phone only talks to the website.

### Which student a new patient gets

Plain rules in `api/src/allocation.rs`, no model. The first group that has anyone in it is used:

1. Students who focus on the call's category and still need it.
2. Any other student who still needs it.
3. Everyone (nobody needs it, or the category is "other").

"Still needs it" means short of the category's minimum, counting patients the student has already been given for that category as if they were passes. A patient stops counting once they have had a completed appointment. This shares patients out before any pass is graded.

Within the group, the patient goes to the student with the most still to go (groups 1 and 2), then the fewest assigned patients, then the most targets met, then at random. With no students at all, the patient is left unassigned.

### Booking

`/book/<token>` (the same token as the registration link) offers the patient their assigned student's free slots:

- two hours long, starting on the hour, inside clinic hours (09:00 to 17:00 UK time);
- only on the weekdays the patient ticked on the form;
- from tomorrow for the next 14 days;
- clear of everything in the student's diary that is not cancelled.

Booking one creates an ordinary appointment, which appears on the Schedule page. A patient can book once through the link; after that it shows their appointment.

`/reschedule/<token>` lets the patient move that appointment to another free slot, under the same rules, any number of times until it starts. Each move texts them the new time. Cancelling is done by staff.

### The visit page

Clicking an appointment on the Schedule opens `/appointments/<id>`, laid out like a clinical record:

- **Patient panel (left):** who they are, their allergies as a warning, what today's visit is, and their last visit.
- **Tabs (middle):** the visit worked through in order.
  - **Summary:** the category and summary from the triage call, reasons for attendance as one-tap chips (saved on the appointment as `reasons`), what is on the chart, and the local model's summary of the earlier visits. The summary is three lines (Treatment, To watch, Next), written from the visit notes by `GET /appointments/{id}/summary` (`api/src/summary.rs`) and shown as it is written. It is kept in `visit_summaries` and written again only when a note changes or **Write again** is clicked. It can leave things out, so the page says the notes remain the record; a summary the model does not finish is thrown away.
  - **Medical:** allergies, medical history and medications, which belong to the patient (JSON lists on `patients`), and dental health questions as answered at this visit (`appointments.dental_health`).
  - **Chart:** all 32 teeth drawn in four quadrants, numbered 8 to 1 and 1 to 8, stored by FDI number in `chart_teeth`. Clicking a tooth records decay, a filling, a crown, root treatment, "to extract" or missing, each drawn onto the tooth.
  - **X-rays:** images on the patient's record (`xrays`, stored in the database), with upload, a large view and delete. PNG, JPEG or WebP up to 12 MB, checked by content. Sample images only. In the large view, **Analyse** runs a small detection model on a panoramic X-ray, on this machine (`POST /xrays/{id}/analyse`, set up in `detector/README.md`), and stores the boxes it draws around possible caries, possible periapical lesions and impacted teeth. The boxes stay hidden until **Show model findings** is clicked, so the student reads the image first and then compares. They are a prompt to look closer, not a diagnosis: the model misses about half of what is labelled (figures in `detector/README.md`).
  - **Conclusion:** a supervisor grades each clinical target the student was assessed on (pass or not yet) and signs.
- **Notes (right):** the note for this visit (`appointments.notes`), with the patient's earlier visits beneath: a link to each, its status, who saw them, the reasons and the note.
- **Header actions:** a scheduled visit offers **Patient arrived** (sets it in progress) and **Did not attend**; a visit in progress offers **Sign visit**.

**Signing closes the loop.** `POST /appointments/{id}/sign` marks the visit completed and adds one to the student's graded passes for every target passed. Those passes are what allocation reads when it chooses a student for the next patient. A visit can be signed once.

**Closed visits are read-only.** A visit is closed once it is signed off, cancelled, or marked did not attend. The page then shows everything without edit controls, and the API refuses changes to the visit's notes, reasons and dental health.

Right-clicking an appointment on the Schedule still gives Edit and the status changes.

### Demo data

`python3 db/seed_demo.py` fills the running database with a believable clinic: 10 more students, 76 patients with medical histories and charts, five weeks of appointments (signed-off visits with notes behind today, a full schedule ahead), and triage calls, six of them waiting for review. `python3 db/seed_demo.py --remove` takes it all out again and leaves everything else alone.

`python3 db/seed_xrays.py` then adds sample panoramic X-rays to appointments already there: three on the first appointments still to come, ready to analyse, and five on the latest signed visits, already analysed. It needs the API and the detector running; `--remove` takes them out. The images are open research data (`db/sample-xrays/README.md`).

Everything in it is made up. Patient phone numbers are in 07700 900xxx, the range Ofcom reserves for drama, and the calls waiting for review have no number at all, so nothing in the demo data can be texted.

### One public tunnel

A single ngrok tunnel points at the web app (port 3000): `ngrok http 3000`. It serves two things:

- `/register/<token>`, the patient form. `PUBLIC_WEB_URL` in `api/.env` must be the tunnel's address, because the texted link is built on it.
- `POST /calls`, the ElevenLabs post-call webhook. The web app passes it straight through to the API (a rewrite in `web/next.config.ts`), signature and body untouched.

On ngrok's free plan a patient sees ngrok's warning page first and has to tap "Visit Site" before the form. The staff pages are also reachable at the tunnel's address, though from anywhere but this laptop they cannot load any data.

## Confirmation text

When ElevenLabs posts a finished call to `POST /calls` and the call is saved, the API texts the caller:

> Thanks, we've received your request and it is being reviewed by our care team.

The text never contains a name, symptoms or other clinical detail.

- It goes to the number the caller asked to be reached on during the call (the local model picks it out of the transcript), otherwise to the number the call came from. Either way it must be a UK mobile; anything else is skipped and logged. Because the number comes from the summary step, the text goes out a few seconds after the call is saved.
- It is sent through Twilio from the alphanumeric sender ID `Apollo`. That is one-way: patients cannot reply.
- One text per call. If ElevenLabs retries the webhook, no second text is sent (`calls.confirmation_sms_at` records the send).
- A failed or slow text never changes the webhook's response. Outcomes are logged with the Twilio message SID, status and error code; phone numbers are masked to the last three digits.

### Configuration (`api/.env`)

| Variable | Purpose |
|---|---|
| `SMS_ENABLED` | `true` to send. Anything else skips sending and logs that it was skipped. |
| `TWILIO_ACCOUNT_SID` | Account SID (starts with `AC`). |
| `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` | Preferred credentials (a Twilio API key). |
| `TWILIO_AUTH_TOKEN` | Used when no API key is set. |
| `SMS_SENDER_ID` | Sender name, default `Apollo`. Up to 11 letters, digits and spaces, with at least one letter. |

With `SMS_ENABLED=true` and no credentials, the API refuses to start. To turn texting off, set `SMS_ENABLED=false` and restart.

### Manual check

Sends one real text and prints Twilio's answer. It refuses to run unless `TEST_SMS_TO` is set.

```sh
cd api && TEST_SMS_TO="07..." cargo run -- sms-test
```

### Tests

```sh
cd api
cargo test               # number handling and the Twilio call, against a local stand-in
cargo test -- --ignored  # webhook tests; need the Postgres from docker-compose.yml
```

No test calls the real Twilio API.

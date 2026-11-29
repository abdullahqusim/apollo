-- Needed for the no-overlap rules on appointments.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- The fixed set of clinical targets. Keep in step with api/src/targets.rs.
CREATE TYPE clinical_target AS ENUM (
    'examinations',
    'cleanings',
    'gaining_consent',
    'fillings',
    'root_canals',
    'dentures',
    'extractions',
    'injections'
);

CREATE TABLE students (
    id         INT PRIMARY KEY,          -- university student number
    name       TEXT NOT NULL,
    clinic_bay INT NOT NULL CHECK (clinic_bay BETWEEN 1 AND 50), -- bay number
    year       SMALLINT NOT NULL CHECK (year BETWEEN 1 AND 5),

    -- Graded passes per clinical target, e.g. {"extractions": 4, "dentures": 1}.
    -- A missing target means 0. Doing the treatment is not enough; only a graded
    -- pass adds one. The minimums are in api/src/targets.rs; students can go past them.
    passes JSONB NOT NULL DEFAULT '{}'
        CHECK (passes - enum_range(NULL::clinical_target)::text[] = '{}'), -- keys must be clinical targets

    -- Targets the student has chosen to work on, e.g. '{extractions,dentures}'.
    focus clinical_target[] NOT NULL DEFAULT '{}',

    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE patients (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          TEXT NOT NULL,
    date_of_birth DATE NOT NULL,
    sex           TEXT NOT NULL CHECK (sex IN ('male', 'female', 'other', 'prefer_not_to_say')),
    phone         TEXT NOT NULL UNIQUE,
    email         TEXT,                  -- optional
    address       TEXT NOT NULL,
    -- Weekdays the patient can attend: mon, tue, wed, thu, fri. At least one.
    availability  TEXT[] NOT NULL CHECK (
        cardinality(availability) >= 1 AND availability <@ ARRAY['mon','tue','wed','thu','fri']
    ),
    student_id    INT REFERENCES students(id) ON DELETE SET NULL, -- the student they are assigned to, if any
    -- Clinical background, edited on the visit page. Each is a JSON list:
    -- allergies [{substance, reaction, severity}], medical_history [{name, note}],
    -- medications [{name, dose}].
    allergies       JSONB NOT NULL DEFAULT '[]',
    medical_history JSONB NOT NULL DEFAULT '[]',
    medications     JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE calls (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id TEXT UNIQUE,          -- ElevenLabs conversation id, null for fake transcripts
    caller_phone    TEXT,                 -- the number the call came from (caller ID), if any
    contact_phone   TEXT,                 -- the UK mobile the caller asked to be reached on, in E.164, if they gave one
    patient_id      UUID REFERENCES patients(id) ON DELETE SET NULL, -- the patient the caller registered as
    transcript      TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'in_progress', -- in_progress | ended
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at        TIMESTAMPTZ,
    -- When the confirmation text was sent to the caller. Null means not sent; it
    -- is what stops a retried webhook from texting twice.
    confirmation_sms_at TIMESTAMPTZ,

    -- Written by the local model once the call is saved. No personal details.
    -- The kind of treatment the call is about: a clinical_target the model may
    -- pick (see `triageable` in api/src/targets.rs), or 'other' if none fits.
    category        TEXT,
    summary         TEXT,
    summary_started_at TIMESTAMPTZ,       -- when the model was last asked; null if never
    summary_failed  BOOLEAN NOT NULL DEFAULT false, -- the last attempt gave no usable answer
    -- When a clinician approved the call. Approval texts the caller a link to
    -- /register/<registration_token> on the web app, the form that creates their patient record.
    approved_at     TIMESTAMPTZ,
    rejected_at     TIMESTAMPTZ,          -- a call is approved or rejected, never both
    registration_token  TEXT UNIQUE,
    registration_sms_at TIMESTAMPTZ      -- null until the link text has been sent
);

-- Text messages with a patient. Outbound rows are what staff typed (saved, not
-- sent) and the "you're registered" text (sent). Nothing is received.
CREATE TABLE messages (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    direction  TEXT NOT NULL CHECK (direction IN ('outbound', 'inbound')),
    body       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX messages_patient_idx ON messages (patient_id, created_at);

CREATE TABLE appointments (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES patients(id),
    -- Always the patient's assigned student at the time of booking.
    student_id INT  NOT NULL REFERENCES students(id),
    starts_at  TIMESTAMPTZ NOT NULL,
    ends_at    TIMESTAMPTZ NOT NULL CHECK (ends_at > starts_at),
    -- Start and end both fall on a 15-minute mark.
    CONSTRAINT appointments_quarter_hours CHECK (
        EXTRACT(EPOCH FROM starts_at)::bigint % 900 = 0
        AND EXTRACT(EPOCH FROM ends_at)::bigint % 900 = 0
    ),
    status     TEXT NOT NULL DEFAULT 'scheduled'
               CHECK (status IN ('scheduled', 'in_progress', 'completed', 'did_not_attend', 'cancelled')),
    -- What the student wrote up for this visit.
    notes      TEXT NOT NULL DEFAULT '',
    -- Intake: why the patient came, and their answers about their dental health
    -- as {question: answer}.
    reasons       TEXT[] NOT NULL DEFAULT '{}',
    dental_health JSONB NOT NULL DEFAULT '{}',
    -- Sign-off by a supervisor: each clinical target assessed in the visit, as
    -- {target: "pass" | "not_yet"}. A pass adds one to the student's passes.
    outcomes   JSONB NOT NULL DEFAULT '{}',
    signed_by  TEXT,
    signed_at  TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- A student, and a patient, can only be in one appointment at a time.
    -- Cancelled appointments do not block the time.
    CONSTRAINT appointments_student_no_overlap
        EXCLUDE USING gist (student_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
        WHERE (status <> 'cancelled'),
    CONSTRAINT appointments_patient_no_overlap
        EXCLUDE USING gist (patient_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
        WHERE (status <> 'cancelled')
);

-- A patient's dental chart: one row per tooth that is anything other than sound.
-- Teeth use FDI numbering (11-18 upper right, 21-28 upper left, 31-38 lower left,
-- 41-48 lower right). Keep the conditions in step with api/src/chart.rs.
CREATE TABLE chart_teeth (
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    tooth      SMALLINT NOT NULL CHECK (tooth / 10 BETWEEN 1 AND 4 AND tooth % 10 BETWEEN 1 AND 8),
    condition  TEXT NOT NULL
               CHECK (condition IN ('decay', 'filled', 'crown', 'root_treated', 'to_extract', 'missing')),
    note       TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (patient_id, tooth)
);

-- The local model's summaries of patients' earlier visits (api/src/summary.rs),
-- kept so each is written once. The key is a SHA-256 of the model, the
-- instructions and the visits summarised, so a changed note gets a new summary.
CREATE TABLE visit_summaries (
    source_key TEXT PRIMARY KEY,
    summary    TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- X-ray images attached to a patient, kept in the database with the rest of the
-- record. Synthetic or openly licensed sample images only. Keep the kinds in
-- step with api/src/xrays.rs.
CREATE TABLE xrays (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id     UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL, -- the visit it was added in
    kind           TEXT NOT NULL
                   CHECK (kind IN ('bitewing', 'periapical', 'panoramic', 'occlusal', 'other')),
    note           TEXT NOT NULL DEFAULT '',
    -- What the detector marked (detector/detect.py), as a list of boxes. NULL
    -- until it has been run; an empty list when it found nothing.
    findings       JSONB,
    content_type   TEXT NOT NULL,
    image          BYTEA NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX xrays_patient_idx ON xrays (patient_id, created_at);

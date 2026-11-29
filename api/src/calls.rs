//! Calls received on the phone line (or pasted as fake transcripts).

use axum::{
    Json,
    body::Bytes,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
};
use chrono::{DateTime, Duration, Utc};
use hmac::{Hmac, KeyInit, Mac};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::Sha256;
use uuid::Uuid;

use crate::{AppState, events::AppEvent, sms, triage};

#[derive(Serialize, sqlx::FromRow)]
pub struct Call {
    id: Uuid,
    /// The patient this caller became, once they have completed the registration form.
    patient_id: Option<Uuid>,
    patient_name: Option<String>,
    transcript: String,
    status: String,
    started_at: DateTime<Utc>,
    /// From the local model; null until it has finished (or if it failed).
    /// A clinical target name, or `other`.
    category: Option<String>,
    summary: Option<String>,
    /// Where the summary is: `none` (never requested), `pending` (the model is
    /// working), `done` or `failed`.
    summary_state: String,
    approved_at: Option<DateTime<Utc>>,
    /// When a clinician rejected the call. A call is approved or rejected, never both.
    rejected_at: Option<DateTime<Utc>>,
    /// When the registration link was texted to the caller.
    registration_sms_at: Option<DateTime<Utc>>,
    /// The form the caller fills in. Set on approval.
    registration_url: Option<String>,
}

/// A query for calls as the API returns them, with `$tail` appended (a `WHERE`
/// clause and so on). `$1` is always the web app's public address, which the
/// registration link is built on.
macro_rules! select_call {
    ($tail:literal) => {
        concat!(
            "SELECT c.id, c.patient_id, p.name AS patient_name, c.transcript, c.status,
                    c.started_at, c.category, c.summary,
                    CASE WHEN c.summary IS NOT NULL THEN 'done'
                         WHEN c.summary_started_at IS NULL THEN 'none'
                         WHEN c.summary_failed THEN 'failed'
                         -- Never finished, e.g. the API restarted mid-summary.
                         WHEN c.summary_started_at < now() - interval '2 minutes' THEN 'failed'
                         ELSE 'pending' END AS summary_state,
                    c.approved_at, c.rejected_at,
                    c.registration_sms_at,
                    $1 || '/register/' || c.registration_token AS registration_url
             FROM calls c LEFT JOIN patients p ON p.id = c.patient_id ",
            $tail
        )
    };
}

#[derive(Deserialize)]
pub struct Filter {
    patient_id: Option<Uuid>,
}

/// Most recent first.
pub async fn list(
    State(state): State<AppState>,
    Query(filter): Query<Filter>,
) -> Result<Json<Vec<Call>>, (StatusCode, String)> {
    let calls = sqlx::query_as(select_call!(
        "WHERE ($2::uuid IS NULL OR c.patient_id = $2)
         ORDER BY c.started_at DESC
         LIMIT 100"
    ))
    .bind(&state.config.public_web_url)
    .bind(filter.patient_id)
    .fetch_all(&state.db)
    .await
    .map_err(|error| (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()))?;
    Ok(Json(calls))
}

// ---------------------------------------------------------------------------
// ElevenLabs post-call webhook
// ---------------------------------------------------------------------------

/// The parts of the `post_call_transcription` payload we use. Unknown keys are
/// ignored, since ElevenLabs adds fields over time.
#[derive(Deserialize)]
struct PostCall {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    data: Option<PostCallData>,
}

#[derive(Deserialize)]
struct PostCallData {
    conversation_id: String,
    #[serde(default)]
    transcript: Vec<Turn>,
    #[serde(default)]
    metadata: Metadata,
    #[serde(default)]
    conversation_initiation_client_data: ClientData,
    /// Left as loose JSON, like `Metadata::phone_call`: an unexpected shape here
    /// must not make the whole webhook unreadable.
    #[serde(default)]
    user_id: Option<Value>,
}

#[derive(Deserialize)]
struct Turn {
    role: String,
    /// Null on turns that are only a tool call.
    #[serde(default)]
    message: Option<String>,
}

#[derive(Deserialize, Default)]
struct Metadata {
    #[serde(default)]
    start_time_unix_secs: Option<i64>,
    #[serde(default)]
    call_duration_secs: Option<i64>,
    /// Present on phone calls; `external_number` is the caller's number.
    #[serde(default)]
    phone_call: Option<Value>,
}

#[derive(Deserialize, Default)]
struct ClientData {
    #[serde(default)]
    dynamic_variables: serde_json::Map<String, Value>,
}

/// The number the caller rang from. ElevenLabs can give it in three places: the
/// `system__caller_id` variable, the call metadata, and (on some phone calls) the
/// user ID. The user ID is free text, so it counts only if it reads as a number.
fn caller_number(data: &PostCallData) -> Option<String> {
    fn text(value: Option<&Value>) -> Option<&str> {
        value.and_then(Value::as_str).map(str::trim).filter(|text| !text.is_empty())
    }
    let variables = &data.conversation_initiation_client_data.dynamic_variables;
    text(variables.get("system__caller_id"))
        .or_else(|| text(data.metadata.phone_call.as_ref().and_then(|call| call.get("external_number"))))
        .or_else(|| text(data.user_id.as_ref()).filter(|text| looks_like_phone_number(text)))
        .map(str::to_string)
}

/// An optional `+`, then 7 to 15 digits, with spaces allowed.
fn looks_like_phone_number(text: &str) -> bool {
    let digits: String = text.trim_start_matches('+').chars().filter(|c| *c != ' ').collect();
    (7..=15).contains(&digits.len()) && digits.chars().all(|c| c.is_ascii_digit())
}

/// How old a signed request may be before it is refused.
const SIGNATURE_TOLERANCE_SECS: i64 = 30 * 60;

/// Checks the `ElevenLabs-Signature` header: `t=<unix time>,v0=<hex HMAC-SHA256>`,
/// where the HMAC is over `<unix time>.<raw body>` with the webhook's secret.
fn verify_signature(secret: &str, header: Option<&str>, body: &[u8]) -> Result<(), &'static str> {
    let header = header.ok_or("Missing ElevenLabs-Signature header.")?;
    let mut timestamp = None;
    let mut signature = None;
    for part in header.split(',') {
        match part.trim().split_once('=') {
            Some(("t", value)) => timestamp = Some(value),
            Some(("v0", value)) => signature = Some(value),
            _ => {}
        }
    }
    let timestamp = timestamp.ok_or("Malformed ElevenLabs-Signature header.")?;
    let signature = signature.ok_or("Malformed ElevenLabs-Signature header.")?;

    let sent_at: i64 = timestamp.parse().map_err(|_| "Malformed signature timestamp.")?;
    if (Utc::now().timestamp() - sent_at).abs() > SIGNATURE_TOLERANCE_SECS {
        return Err("Signature timestamp is too old.");
    }

    let expected = hex::decode(signature).map_err(|_| "Malformed signature.")?;
    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes())
        .map_err(|_| "Invalid webhook secret.")?;
    mac.update(timestamp.as_bytes());
    mac.update(b".");
    mac.update(body);
    // Constant-time comparison.
    mac.verify_slice(&expected).map_err(|_| "Signature does not match.")
}

/// `POST /calls`: the ElevenLabs post-call webhook. Saves the finished call and
/// its transcript, then texts the caller a confirmation (see `sms.rs`). A retry of
/// the same conversation updates the row, not adds one, and does not text again.
pub async fn post_call_webhook(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>, (StatusCode, String)> {
    match &state.config.elevenlabs_webhook_secret {
        Some(secret) => {
            let header = headers.get("elevenlabs-signature").and_then(|value| value.to_str().ok());
            verify_signature(secret, header, &body)
                .map_err(|reason| (StatusCode::UNAUTHORIZED, reason.to_string()))?;
        }
        None => tracing::warn!(
            "ELEVENLABS_WEBHOOK_SECRET is not set: accepting an unsigned post-call webhook"
        ),
    }

    let payload: PostCall = serde_json::from_slice(&body)
        .map_err(|error| (StatusCode::BAD_REQUEST, format!("Invalid payload: {error}")))?;

    // Other event types (audio, failed call initiation) are acknowledged and ignored,
    // so ElevenLabs does not count them as failed deliveries.
    let Some(data) = payload.data.filter(|_| payload.kind == "post_call_transcription") else {
        return Ok(Json(json!({ "ok": true, "ignored": payload.kind })));
    };

    let transcript = data
        .transcript
        .iter()
        .filter_map(|turn| {
            let message = turn.message.as_deref()?.trim();
            if message.is_empty() {
                return None;
            }
            let speaker = if turn.role == "agent" { "Agent" } else { "Caller" };
            Some(format!("{speaker}: {message}"))
        })
        .collect::<Vec<_>>()
        .join("\n");

    let started_at = data
        .metadata
        .start_time_unix_secs
        .and_then(|secs| DateTime::from_timestamp(secs, 0))
        .unwrap_or_else(Utc::now);
    let ended_at = started_at + Duration::seconds(data.metadata.call_duration_secs.unwrap_or(0));

    // `None` is fine: the call is still saved, and no text is sent unless the
    // summary step finds a number the caller gave in conversation.
    let caller_phone = caller_number(&data);

    let internal = |error: sqlx::Error| {
        tracing::error!(conversation_id = %data.conversation_id, "post-call webhook not saved: {error}");
        (StatusCode::INTERNAL_SERVER_ERROR, error.to_string())
    };

    // The line is for new patients, so a call is never matched to an existing
    // patient. It gets one only when the caller completes the registration form.
    let call_id: Uuid = sqlx::query_scalar(
        "INSERT INTO calls
             (conversation_id, caller_phone, transcript, status, started_at, ended_at,
              summary_started_at)
         VALUES ($1, $2, $3, 'ended', $4, $5, now())
         ON CONFLICT (conversation_id) DO UPDATE
             SET caller_phone = EXCLUDED.caller_phone,
                 transcript   = EXCLUDED.transcript,
                 status       = EXCLUDED.status,
                 started_at   = EXCLUDED.started_at,
                 ended_at     = EXCLUDED.ended_at,
                 summary_started_at = EXCLUDED.summary_started_at,
                 summary_failed     = false
         RETURNING id",
    )
    .bind(&data.conversation_id)
    .bind(&caller_phone)
    .bind(&transcript)
    .bind(started_at)
    .bind(ended_at)
    .fetch_one(&state.db)
    .await
    .map_err(internal)?;

    tracing::info!(conversation_id = %data.conversation_id, %call_id, "saved post-call webhook");

    let _ = state.events.send(AppEvent::Call {
        call_id,
        kind: "call_saved".into(),
        detail: format!("{} characters", transcript.chars().count()),
    });

    // The rest runs in the background, so a slow model or a failed SMS never
    // changes the answer ElevenLabs gets for a saved call. The summary comes
    // first because it is what finds a number the caller gave in conversation;
    // the call was saved as "being summarised", so the page shows that at once.
    let background = state.clone();
    tokio::spawn(async move {
        triage::run(background.clone(), call_id, transcript).await;
        sms::confirm_call(background, call_id).await;
    });

    Ok(Json(json!({ "ok": true, "call_id": call_id })))
}

// ---------------------------------------------------------------------------
// Clinician approval
// ---------------------------------------------------------------------------

#[derive(Serialize)]
pub struct Approved {
    call: Call,
    /// What happened to the registration link text: `sent`, `already_sent`,
    /// `not_needed` (the caller has already registered), `disabled`, `no_mobile`
    /// (the caller gave no UK mobile and did not call from one) or `failed`.
    text: &'static str,
}

/// `POST /calls/{id}/approve`: a clinician has reviewed the call. The caller is
/// texted a link to the web app's form that creates their patient record. Safe to repeat:
/// the link is texted once, and a failed text is retried on the next request.
pub async fn approve(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Approved>, (StatusCode, String)> {
    let internal = |error: sqlx::Error| (StatusCode::INTERNAL_SERVER_ERROR, error.to_string());

    #[allow(clippy::type_complexity)]
    let row: Option<(
        Option<String>,
        Option<String>,
        Option<Uuid>,
        Option<String>,
        Option<DateTime<Utc>>,
    )> =
        sqlx::query_as(
            "UPDATE calls
             SET approved_at = COALESCE(approved_at, now()),
                 registration_token = COALESCE(registration_token, $2)
             WHERE id = $1 AND rejected_at IS NULL
             RETURNING contact_phone, caller_phone, patient_id, registration_token,
                       registration_sms_at",
        )
        .bind(id)
        // Ten random hex characters: short enough to keep the texted link tidy,
        // and far too many possibilities to guess a live link.
        .bind(&Uuid::new_v4().simple().to_string()[..10])
        .fetch_optional(&state.db)
        .await
        .map_err(internal)?;
    let Some((contact_phone, caller_phone, patient_id, token, texted_at)) = row else {
        return Err(not_changed(&state, id, "This call has already been rejected.").await);
    };

    let text = match (&state.config.sms, token) {
        _ if patient_id.is_some() => "not_needed",
        _ if texted_at.is_some() => "already_sent",
        (None, _) | (_, None) => "disabled",
        (Some(config), Some(token)) => {
            match sms::text_number(contact_phone.as_deref(), caller_phone.as_deref()) {
                None => "no_mobile",
                Some(to) => send_registration_link(&state, config, id, &to, &token).await,
            }
        }
    };

    let call: Call = sqlx::query_as(select_call!("WHERE c.id = $2"))
        .bind(&state.config.public_web_url)
        .bind(id)
        .fetch_one(&state.db)
        .await
        .map_err(internal)?;

    let _ = state.events.send(AppEvent::Call {
        call_id: id,
        kind: "approved".into(),
        detail: format!("registration link text: {text}"),
    });
    Ok(Json(Approved { call, text }))
}

/// Why an approve or reject changed nothing: the call does not exist, or it has
/// already been decided the other way.
async fn not_changed(state: &AppState, id: Uuid, decided: &str) -> (StatusCode, String) {
    let exists = sqlx::query_scalar::<_, Uuid>("SELECT id FROM calls WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await;
    match exists {
        Ok(Some(_)) => (StatusCode::CONFLICT, decided.to_string()),
        Ok(None) => (StatusCode::NOT_FOUND, "No call with that ID.".into()),
        Err(error) => (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()),
    }
}

/// `POST /calls/{id}/reject`: a clinician has decided not to take the call
/// further. Nothing is texted to the caller. An approved call cannot be rejected.
pub async fn reject(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Call>, (StatusCode, String)> {
    let internal = |error: sqlx::Error| (StatusCode::INTERNAL_SERVER_ERROR, error.to_string());

    let rejected: Option<Uuid> = sqlx::query_scalar(
        "UPDATE calls SET rejected_at = COALESCE(rejected_at, now())
         WHERE id = $1 AND approved_at IS NULL RETURNING id",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal)?;
    if rejected.is_none() {
        return Err(not_changed(&state, id, "This call has already been approved.").await);
    }

    let call: Call = sqlx::query_as(select_call!("WHERE c.id = $2"))
        .bind(&state.config.public_web_url)
        .bind(id)
        .fetch_one(&state.db)
        .await
        .map_err(internal)?;
    let _ = state.events.send(AppEvent::Call {
        call_id: id,
        kind: "rejected".into(),
        detail: "rejected by a clinician".into(),
    });
    Ok(Json(call))
}

/// Texts the registration link, at most once per call.
async fn send_registration_link(
    state: &AppState,
    config: &sms::SmsConfig,
    call_id: Uuid,
    to: &str,
    token: &str,
) -> &'static str {
    // Claim the send first, so two clicks cannot text the caller twice.
    let claimed: Result<Option<Uuid>, sqlx::Error> = sqlx::query_scalar(
        "UPDATE calls SET registration_sms_at = now()
         WHERE id = $1 AND registration_sms_at IS NULL RETURNING id",
    )
    .bind(call_id)
    .fetch_optional(&state.db)
    .await;
    match claimed {
        Ok(Some(_)) => {}
        Ok(None) => return "already_sent",
        Err(error) => {
            tracing::error!(%call_id, "registration SMS not sent: {error}");
            return "failed";
        }
    }

    let link = format!("{}/register/{token}", state.config.public_web_url);
    match sms::send_sms(&state.http, config, to, &sms::registration_body(&link)).await {
        Ok(sent) => {
            tracing::info!(%call_id, to = %sms::mask(to), sid = %sent.sid, status = %sent.status, "registration SMS sent");
            "sent"
        }
        Err(error) => {
            tracing::error!(%call_id, to = %sms::mask(to), "registration SMS failed: {error}");
            // Release the claim so approving again retries.
            let _ = sqlx::query("UPDATE calls SET registration_sms_at = NULL WHERE id = $1")
                .bind(call_id)
                .execute(&state.db)
                .await;
            "failed"
        }
    }
}

#[cfg(test)]
mod tests {
    use std::{sync::Arc, time::Duration};

    use axum::http::StatusCode;
    use serde_json::json;
    use sqlx::postgres::PgPoolOptions;
    use tokio::sync::broadcast;

    use super::*;
    use crate::{config::Config, sms::tests::MockTwilio};

    async fn state(twilio: &MockTwilio) -> AppState {
        dotenvy::dotenv().ok();
        let database_url = std::env::var("DATABASE_URL").expect("DATABASE_URL");
        AppState {
            db: PgPoolOptions::new().connect(&database_url).await.expect("database"),
            config: Arc::new(Config {
                database_url,
                bind_addr: String::new(),
                web_origin: String::new(),
                triage_model: String::new(),
                detector_dir: Default::default(),
                public_web_url: "http://apollo.test".into(),
                // Nothing listens here, so the summary step fails fast and is ignored.
                ollama_url: "http://127.0.0.1:9".into(),
                elevenlabs_webhook_secret: None,
                sms: Some(twilio.config()),
            }),
            http: reqwest::Client::new(),
            events: broadcast::channel(16).0,
        }
    }

    /// Posts a post-call webhook from a synthetic caller and returns the call's ID.
    async fn post(state: &AppState, conversation_id: &str) -> Uuid {
        post_data(
            state,
            json!({
                "conversation_id": conversation_id,
                "transcript": [{ "role": "user", "message": "My tooth hurts." }],
                "conversation_initiation_client_data": {
                    "dynamic_variables": { "system__caller_id": "+447700900123" }
                }
            }),
        )
        .await
    }

    /// Posts a post-call webhook with the given `data` and returns the call's ID.
    async fn post_data(state: &AppState, data: Value) -> Uuid {
        let body = json!({ "type": "post_call_transcription", "data": data });
        let Json(reply) = post_call_webhook(
            State(state.clone()),
            HeaderMap::new(),
            Bytes::from(body.to_string()),
        )
        .await
        .expect("the webhook answers 200");
        assert_eq!(reply["ok"], true);
        reply["call_id"].as_str().unwrap().parse().unwrap()
    }

    /// The text is sent by a background task, so wait for the calls to settle.
    async fn settle() {
        tokio::time::sleep(Duration::from_millis(800)).await;
    }

    async fn sent_at(state: &AppState, call_id: Uuid) -> Option<DateTime<Utc>> {
        sqlx::query_scalar("SELECT confirmation_sms_at FROM calls WHERE id = $1")
            .bind(call_id)
            .fetch_one(&state.db)
            .await
            .unwrap()
    }

    async fn delete(state: &AppState, call_id: Uuid) {
        sqlx::query("DELETE FROM calls WHERE id = $1").bind(call_id).execute(&state.db).await.unwrap();
    }

    fn data(value: Value) -> PostCallData {
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn the_caller_number_is_read_from_wherever_elevenlabs_puts_it() {
        let variable = data(json!({
            "conversation_id": "c",
            "user_id": "+447700900003",
            "metadata": { "phone_call": { "external_number": "+447700900002" } },
            "conversation_initiation_client_data": {
                "dynamic_variables": { "system__caller_id": "+447700900001" }
            }
        }));
        assert_eq!(caller_number(&variable).as_deref(), Some("+447700900001"));

        let metadata = data(json!({
            "conversation_id": "c",
            "user_id": "+447700900003",
            "metadata": { "phone_call": { "external_number": "+447700900002" } }
        }));
        assert_eq!(caller_number(&metadata).as_deref(), Some("+447700900002"));

        let user_id = data(json!({ "conversation_id": "c", "user_id": "+447700900003" }));
        assert_eq!(caller_number(&user_id).as_deref(), Some("+447700900003"));

        // A user ID that is not a number, a web call with no phone details, and
        // fields of an unexpected shape all mean "no number", never an error.
        for value in [
            json!({ "conversation_id": "c", "user_id": "user_8f3a2c" }),
            json!({ "conversation_id": "c", "metadata": { "phone_call": null }, "user_id": null }),
            json!({ "conversation_id": "c", "metadata": { "phone_call": "none" }, "user_id": 42 }),
            json!({ "conversation_id": "c" }),
        ] {
            assert_eq!(caller_number(&data(value)), None);
        }
    }

    // The rest need the Postgres from docker-compose.yml: `cargo test -- --ignored`.

    #[tokio::test]
    #[ignore = "needs the database"]
    async fn a_call_with_no_number_anywhere_is_saved_and_not_texted() {
        let twilio = MockTwilio::accepting().await;
        let state = state(&twilio).await;

        // `post_data` asserts the normal success response.
        let call_id = post_data(
            &state,
            json!({
                "conversation_id": format!("test-{}", Uuid::new_v4()),
                "transcript": [
                    { "role": "agent", "message": "Is the number you're calling from okay?" },
                    { "role": "user", "message": "Yes." }
                ]
            }),
        )
        .await;
        settle().await;

        assert_eq!(twilio.count(), 0);
        assert!(sent_at(&state, call_id).await.is_none());
        delete(&state, call_id).await;
    }

    #[tokio::test]
    #[ignore = "needs the database"]
    async fn a_number_only_in_the_call_metadata_is_texted() {
        let twilio = MockTwilio::accepting().await;
        let state = state(&twilio).await;

        let call_id = post_data(
            &state,
            json!({
                "conversation_id": format!("test-{}", Uuid::new_v4()),
                "transcript": [{ "role": "user", "message": "Yes, this number is fine." }],
                "metadata": { "phone_call": { "external_number": "+447700900456" } }
            }),
        )
        .await;
        settle().await;

        assert_eq!(twilio.count(), 1);
        assert_eq!(twilio.requests.lock().unwrap()[0]["To"], "+447700900456");
        delete(&state, call_id).await;
    }

    #[tokio::test]
    #[ignore = "needs the database"]
    async fn a_repeated_webhook_texts_the_caller_once() {
        let twilio = MockTwilio::accepting().await;
        let state = state(&twilio).await;
        let conversation_id = format!("test-{}", Uuid::new_v4());

        let call_id = post(&state, &conversation_id).await;
        settle().await;
        assert_eq!(post(&state, &conversation_id).await, call_id);
        settle().await;

        assert_eq!(twilio.count(), 1);
        assert_eq!(twilio.requests.lock().unwrap()[0]["To"], "+447700900123");
        assert!(sent_at(&state, call_id).await.is_some());
        delete(&state, call_id).await;
    }

    #[tokio::test]
    #[ignore = "needs the database"]
    async fn a_failed_text_does_not_fail_the_webhook() {
        let error = json!({ "code": 20003, "message": "Authenticate", "status": 401 });
        let twilio = MockTwilio::start(StatusCode::UNAUTHORIZED, error, Duration::ZERO).await;
        let state = state(&twilio).await;

        // `post` asserts the normal success response.
        let call_id = post(&state, &format!("test-{}", Uuid::new_v4())).await;
        settle().await;

        assert_eq!(twilio.count(), 1);
        // Not marked as sent, so a later retry can try again.
        assert!(sent_at(&state, call_id).await.is_none());
        delete(&state, call_id).await;
    }

    #[tokio::test]
    #[ignore = "needs the database"]
    async fn approving_texts_the_registration_link_once() {
        let twilio = MockTwilio::accepting().await;
        let state = state(&twilio).await;
        let call_id = post(&state, &format!("test-{}", Uuid::new_v4())).await;
        settle().await; // the confirmation text

        let Json(first) = approve(State(state.clone()), Path(call_id)).await.unwrap();
        let Json(second) = approve(State(state.clone()), Path(call_id)).await.unwrap();

        assert_eq!((first.text, second.text), ("sent", "already_sent"));
        assert!(first.call.approved_at.is_some());
        let link = first.call.registration_url.clone().expect("a registration link");
        assert!(link.starts_with("http://apollo.test/register/"));
        assert_eq!(twilio.count(), 2, "one confirmation and one link");
        assert!(twilio.requests.lock().unwrap()[1]["Body"].contains(&link));
        delete(&state, call_id).await;
    }

    #[tokio::test]
    #[ignore = "needs the database"]
    async fn registering_then_booking_texts_the_appointment_to_the_number_on_the_form() {
        use crate::{patients::PatientFields, register};

        let twilio = MockTwilio::accepting().await;
        let state = state(&twilio).await;
        let call_id = post(&state, &format!("test-{}", Uuid::new_v4())).await;
        settle().await;
        let Json(approved) = approve(State(state.clone()), Path(call_id)).await.unwrap();
        let token = approved.call.registration_url.unwrap().rsplit('/').next().unwrap().to_string();

        // The form gives a different number from the one the call came from.
        let phone = format!("07700 9{:05}", rand_digits());
        let fields: PatientFields = serde_json::from_value(json!({
            "name": "Synthetic Tester", "date_of_birth": "1990-01-01", "sex": "other",
            "phone": phone, "address": "1 Test Street", "availability": ["mon"]
        }))
        .unwrap();
        let (status, _) =
            register::submit(State(state.clone()), Path(token.clone()), Json(fields)).await.unwrap();
        settle().await;

        assert_eq!(status, StatusCode::CREATED);
        let entered = format!("+44{}", phone.replace(' ', "").trim_start_matches('0'));

        // The new patient is assigned a student whenever there are any.
        let (assigned, students): (bool, i64) = sqlx::query_as(
            "SELECT student_id IS NOT NULL, (SELECT count(*) FROM students)
             FROM patients WHERE phone = $1",
        )
        .bind(&phone)
        .fetch_one(&state.db)
        .await
        .unwrap();
        assert_eq!(assigned, students > 0);

        // With no student there is nothing to book, so they are texted now.
        if !assigned {
            let requests = twilio.requests.lock().unwrap().clone();
            assert_eq!(requests.len(), 3, "confirmation, link and registered");
            assert_eq!(requests[2]["To"], entered);
            assert_eq!(requests[2]["Body"], sms::REGISTERED_BODY);
        }

        // With a student, nothing is texted until they book. A slot can be
        // booked once, and the text then gives the appointment.
        if assigned {
            use crate::booking;
            assert_eq!(twilio.count(), 2, "nothing is texted at registration");

            let Json(offer) = booking::get(State(state.clone()), Path(token.clone())).await.unwrap();
            let offer = serde_json::to_value(&offer).unwrap();
            assert!(offer["appointment"].is_null());
            // The form said Mondays only.
            let starts_at = offer["days"][0]["slots"][0]["starts_at"].clone();
            let choice = || serde_json::from_value(json!({ "starts_at": starts_at })).unwrap();

            let (status, _) =
                booking::book(State(state.clone()), Path(token.clone()), Json(choice())).await.unwrap();
            assert_eq!(status, StatusCode::CREATED);
            let again = booking::book(State(state.clone()), Path(token.clone()), Json(choice())).await;
            assert_eq!(again.err().unwrap().0, StatusCode::CONFLICT);

            let Json(after) = booking::get(State(state.clone()), Path(token.clone())).await.unwrap();
            let after = serde_json::to_value(&after).unwrap();
            assert_eq!(after["appointment"]["starts_at"], starts_at);
            assert_eq!(after["days"], json!([]));

            settle().await;
            let requests = twilio.requests.lock().unwrap().clone();
            assert_eq!(requests.len(), 3, "confirmation, link and booked");
            assert_eq!(requests[2]["To"], entered);
            assert!(requests[2]["Body"].starts_with("Your appointment is booked with "));
            assert!(requests[2]["Body"].ends_with(&format!("http://apollo.test/reschedule/{token}")));

            // The link in that text moves the appointment to another free slot,
            // and texts the new time.
            let Json(change) = booking::get_move(State(state.clone()), Path(token.clone())).await.unwrap();
            let change = serde_json::to_value(&change).unwrap();
            assert_eq!(change["appointment"]["starts_at"], starts_at);
            let new_start = change["days"][0]["slots"][0]["starts_at"].clone();
            assert_ne!(new_start, starts_at, "the current time is not offered");
            let Json(moved) = booking::move_to(
                State(state.clone()),
                Path(token.clone()),
                Json(serde_json::from_value(json!({ "starts_at": new_start })).unwrap()),
            )
            .await
            .unwrap();
            assert_eq!(serde_json::to_value(moved).unwrap()["starts_at"], new_start);

            let Json(after) = booking::get(State(state.clone()), Path(token.clone())).await.unwrap();
            assert_eq!(serde_json::to_value(&after).unwrap()["appointment"]["starts_at"], new_start);
            let appointments: i64 = sqlx::query_scalar(
                "SELECT count(*) FROM appointments WHERE patient_id = (SELECT id FROM patients WHERE phone = $1)",
            )
            .bind(&phone)
            .fetch_one(&state.db)
            .await
            .unwrap();
            assert_eq!(appointments, 1, "moving does not add a second appointment");

            settle().await;
            let requests = twilio.requests.lock().unwrap().clone();
            assert_eq!(requests.len(), 4, "and a text for the move");
            assert!(requests[3]["Body"].contains(" has been moved.\n\n"));
            assert!(requests[2]["Body"].contains("Monday "));

            sqlx::query("DELETE FROM appointments WHERE patient_id = (SELECT id FROM patients WHERE phone = $1)")
                .bind(&phone)
                .execute(&state.db)
                .await
                .unwrap();
        }

        delete(&state, call_id).await;
        sqlx::query("DELETE FROM patients WHERE phone = $1").bind(&phone).execute(&state.db).await.unwrap();
    }

    fn rand_digits() -> u32 {
        Uuid::new_v4().as_u128() as u32 % 100_000
    }

    #[tokio::test]
    #[ignore = "needs the database"]
    async fn a_call_is_approved_or_rejected_never_both() {
        let twilio = MockTwilio::accepting().await;
        let state = state(&twilio).await;

        let rejected = post(&state, &format!("test-{}", Uuid::new_v4())).await;
        let approved = post(&state, &format!("test-{}", Uuid::new_v4())).await;
        settle().await; // the two confirmation texts

        let Json(call) = reject(State(state.clone()), Path(rejected)).await.unwrap();
        assert!(call.rejected_at.is_some() && call.approved_at.is_none());
        let refused = approve(State(state.clone()), Path(rejected)).await.err().unwrap();
        assert_eq!(refused.0, StatusCode::CONFLICT);
        assert_eq!(twilio.count(), 2, "rejecting texts nobody");

        let _ = approve(State(state.clone()), Path(approved)).await.unwrap();
        let refused = reject(State(state.clone()), Path(approved)).await.err().unwrap();
        assert_eq!(refused.0, StatusCode::CONFLICT);

        delete(&state, rejected).await;
        delete(&state, approved).await;
    }
}

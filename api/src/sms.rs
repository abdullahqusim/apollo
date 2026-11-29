//! Texts to a caller: a confirmation once their call has been saved; after a
//! clinician approves the call, a link to the form where they enter their
//! details; and, once they have booked their first appointment, its details.
//!
//! Sent through Twilio from an alphanumeric sender ID ("Apollo"), which is one-way:
//! recipients cannot reply, so there is no inbound handling. UK mobiles only.
//! The body is generic on purpose: no symptoms or other clinical detail.

use std::{env, fmt, time::Duration};

use chrono::{DateTime, Utc};
use chrono_tz::Europe::London;
use serde::Deserialize;
use uuid::Uuid;

use crate::{AppState, events::AppEvent};

const TWILIO_API_URL: &str = "https://api.twilio.com";
/// A slow Twilio must not keep a webhook task alive for long.
const TIMEOUT: Duration = Duration::from_secs(5);

/// Present only when `SMS_ENABLED=true`.
pub struct SmsConfig {
    pub account_sid: String,
    /// HTTP Basic credentials: an API key (SID and secret) when one is configured,
    /// otherwise the account SID and auth token.
    pub username: String,
    pub password: String,
    pub sender_id: String,
    pub api_url: String,
    pub timeout: Duration,
}

impl SmsConfig {
    /// `Ok(None)` when texting is switched off. Errors when it is switched on but
    /// misconfigured, so the server refuses to start instead of failing on a call.
    pub fn from_env() -> anyhow::Result<Option<Self>> {
        let var = |key: &str| env::var(key).ok().filter(|value| !value.trim().is_empty());

        let enabled = var("SMS_ENABLED").is_some_and(|value| value.eq_ignore_ascii_case("true"));
        if !enabled {
            return Ok(None);
        }

        let account_sid = var("TWILIO_ACCOUNT_SID")
            .ok_or_else(|| anyhow::anyhow!("SMS_ENABLED is true but TWILIO_ACCOUNT_SID is not set"))?;
        let (username, password) = match (
            var("TWILIO_API_KEY_SID"),
            var("TWILIO_API_KEY_SECRET"),
            var("TWILIO_AUTH_TOKEN"),
        ) {
            (Some(key), Some(secret), _) => (key, secret),
            (_, _, Some(token)) => (account_sid.clone(), token),
            _ => anyhow::bail!(
                "SMS_ENABLED is true but no Twilio credentials are set: set \
                 TWILIO_API_KEY_SID and TWILIO_API_KEY_SECRET, or TWILIO_AUTH_TOKEN"
            ),
        };

        let sender_id = var("SMS_SENDER_ID").unwrap_or_else(|| "Apollo".to_string());
        if !valid_sender_id(&sender_id) {
            anyhow::bail!(
                "SMS_SENDER_ID {sender_id:?} is not a valid alphanumeric sender ID: up to 11 \
                 characters, letters, digits and spaces only, with at least one letter"
            );
        }

        Ok(Some(Self {
            account_sid,
            username,
            password,
            sender_id,
            api_url: TWILIO_API_URL.to_string(),
            timeout: TIMEOUT,
        }))
    }
}

/// Twilio's rules for an alphanumeric sender ID.
fn valid_sender_id(sender: &str) -> bool {
    sender.len() <= 11
        && sender.chars().all(|c| c.is_ascii_alphanumeric() || c == ' ')
        && sender.chars().any(|c| c.is_ascii_alphabetic())
}

/// "07700 900206", "+44 7700 900206" and "447700900206" all become "+447700900206".
/// `None` for anything that is not a UK mobile number.
pub fn normalise_uk_mobile(raw: &str) -> Option<String> {
    let raw = raw.trim();
    if !raw.chars().all(|c| c.is_ascii_digit() || " -().+".contains(c)) {
        return None;
    }
    let international = raw.starts_with('+');
    if raw.chars().skip(1).any(|c| c == '+') {
        return None;
    }
    let digits: String = raw.chars().filter(char::is_ascii_digit).collect();

    let national = if international {
        let rest = digits.strip_prefix("44")?;
        rest.strip_prefix('0').unwrap_or(rest) // "+44 (0)7700 ..."
    } else if let Some(rest) = digits.strip_prefix("0044").or_else(|| digits.strip_prefix("44")) {
        rest.strip_prefix('0').unwrap_or(rest)
    } else {
        digits.strip_prefix('0')?
    };

    // UK mobiles are 07 plus nine digits. 070 is personal numbering, not mobile.
    let mobile = national.len() == 10 && national.starts_with('7') && !national.starts_with("70");
    mobile.then(|| format!("+44{national}"))
}

/// Only the last three digits ever reach the logs.
pub fn mask(phone: &str) -> String {
    let digits: Vec<char> = phone.chars().filter(char::is_ascii_digit).collect();
    let tail: String = digits[digits.len().saturating_sub(3)..].iter().collect();
    format!("***{tail}")
}

/// The first text, sent as soon as the call is saved. Callers are new patients,
/// so there is no name to greet them by.
pub const CONFIRMATION_BODY: &str =
    "Thanks, we've received your request and it is being reviewed by our care team.";

/// The second text, sent when a clinician approves the call.
pub fn registration_body(link: &str) -> String {
    // The link sits on its own line so a phone does not break it mid-sentence.
    format!(
        "Our care team has reviewed your call.\n\nBook your appointment here:\n{link}"
    )
}

/// The third text for a patient with no student to book with: sent as soon
/// as they complete the registration form.
pub const REGISTERED_BODY: &str =
    "You're now registered with the dental hospital. Our care team will contact you about an appointment.";

/// "Wednesday 2 December, 13:00 to 15:00", in UK time.
fn when(starts_at: DateTime<Utc>, ends_at: DateTime<Utc>) -> String {
    let start = starts_at.with_timezone(&London);
    let end = ends_at.with_timezone(&London);
    format!("{}, {} to {}", start.format("%A %-d %B"), start.format("%H:%M"), end.format("%H:%M"))
}

/// The third text for everyone else: sent once they have booked, so it is their
/// record of the appointment. `reschedule_link` is where they can move it.
pub fn booked_body(
    starts_at: DateTime<Utc>,
    ends_at: DateTime<Utc>,
    student_name: &str,
    reschedule_link: &str,
) -> String {
    format!(
        "Your appointment is booked with {student_name}.\n\n{}\n\nNeed to change it? Reschedule here:\n{reschedule_link}",
        when(starts_at, ends_at),
    )
}

/// Sent each time the patient moves their appointment, so the latest text in
/// their thread is always the right one.
pub fn moved_body(
    starts_at: DateTime<Utc>,
    ends_at: DateTime<Utc>,
    student_name: &str,
    reschedule_link: &str,
) -> String {
    format!(
        "Your appointment with {student_name} has been moved.\n\n{}\n\nNeed to change it again? Reschedule here:\n{reschedule_link}",
        when(starts_at, ends_at),
    )
}

/// What Twilio said about an accepted message.
#[derive(Debug, Deserialize)]
pub struct Sent {
    pub sid: String,
    pub status: String,
}

#[derive(Debug)]
pub enum SmsError {
    /// Twilio answered with an error. Its `message` is left out on purpose,
    /// because it can quote the recipient's number.
    Twilio { http_status: u16, code: Option<i64> },
    /// No usable answer: timeout, connection failure or an unreadable body.
    Transport(String),
}

impl fmt::Display for SmsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SmsError::Twilio { http_status, code: Some(code) } => {
                write!(f, "Twilio error {code} (HTTP {http_status})")
            }
            SmsError::Twilio { http_status, code: None } => write!(f, "Twilio HTTP {http_status}"),
            SmsError::Transport(reason) => write!(f, "{reason}"),
        }
    }
}

#[derive(Deserialize)]
struct TwilioError {
    code: Option<i64>,
}

/// Sends one text. `to` must already be E.164. Never put clinical detail in `body`.
pub async fn send_sms(
    http: &reqwest::Client,
    config: &SmsConfig,
    to: &str,
    body: &str,
) -> Result<Sent, SmsError> {
    let url = format!(
        "{}/2010-04-01/Accounts/{}/Messages.json",
        config.api_url, config.account_sid
    );
    let transport = |error: reqwest::Error| {
        // `without_url` keeps the account SID out of the logs.
        let error = error.without_url();
        SmsError::Transport(if error.is_timeout() {
            "timed out waiting for Twilio".to_string()
        } else {
            error.to_string()
        })
    };

    let response = http
        .post(url)
        .basic_auth(&config.username, Some(&config.password))
        .form(&[("To", to), ("From", config.sender_id.as_str()), ("Body", body)])
        .timeout(config.timeout)
        .send()
        .await
        .map_err(transport)?;

    let status = response.status();
    if status.is_success() {
        response.json::<Sent>().await.map_err(transport)
    } else {
        let code = response.json::<TwilioError>().await.ok().and_then(|error| error.code);
        Err(SmsError::Twilio { http_status: status.as_u16(), code })
    }
}

/// The number a call's texts go to: the one the caller asked to be reached on,
/// otherwise the one they called from. `None` if neither is a UK mobile.
pub fn text_number(contact_phone: Option<&str>, caller_phone: Option<&str>) -> Option<String> {
    contact_phone
        .and_then(normalise_uk_mobile)
        .or_else(|| caller_phone.and_then(normalise_uk_mobile))
}

/// Texts the caller of a saved call, at most once per call. Runs after the
/// summary step, which is what finds a number the caller gave in conversation.
/// Never fails: every outcome is only logged.
pub async fn confirm_call(state: AppState, call_id: Uuid) {
    let Some(config) = &state.config.sms else {
        tracing::info!(%call_id, "confirmation SMS skipped: SMS_ENABLED is not true");
        return;
    };
    let phones: Result<Option<(Option<String>, Option<String>)>, sqlx::Error> =
        sqlx::query_as("SELECT contact_phone, caller_phone FROM calls WHERE id = $1")
            .bind(call_id)
            .fetch_optional(&state.db)
            .await;
    let (contact_phone, caller_phone) = match phones {
        Ok(Some(phones)) => phones,
        Ok(None) => return,
        Err(error) => {
            tracing::error!(%call_id, "confirmation SMS not sent: {error}");
            return;
        }
    };
    let Some(to) = text_number(contact_phone.as_deref(), caller_phone.as_deref()) else {
        tracing::info!(%call_id, "confirmation SMS skipped: no UK mobile number from the caller or the caller ID");
        return;
    };
    let to_masked = mask(&to);

    // Claim the send first, so a retried webhook cannot text the caller twice.
    let claimed: Result<Option<Uuid>, sqlx::Error> = sqlx::query_scalar(
        "UPDATE calls SET confirmation_sms_at = now()
         WHERE id = $1 AND confirmation_sms_at IS NULL RETURNING id",
    )
    .bind(call_id)
    .fetch_optional(&state.db)
    .await;
    match claimed {
        Ok(Some(_)) => {}
        Ok(None) => {
            tracing::info!(%call_id, "confirmation SMS skipped: already sent for this call");
            return;
        }
        Err(error) => {
            tracing::error!(%call_id, "confirmation SMS not sent: {error}");
            return;
        }
    }

    match send_sms(&state.http, config, &to, CONFIRMATION_BODY).await {
        Ok(sent) => {
            tracing::info!(%call_id, to = %to_masked, sid = %sent.sid, status = %sent.status, "confirmation SMS sent");
            let _ = state.events.send(AppEvent::Call {
                call_id,
                kind: "confirmation_sms".into(),
                detail: format!("sent to {to_masked}"),
            });
        }
        Err(error) => {
            let code = match &error {
                SmsError::Twilio { code, .. } => *code,
                SmsError::Transport(_) => None,
            };
            tracing::error!(%call_id, to = %to_masked, ?code, "confirmation SMS failed: {error}");
            // Release the claim so a webhook retry can try again.
            let released = sqlx::query("UPDATE calls SET confirmation_sms_at = NULL WHERE id = $1")
                .bind(call_id)
                .execute(&state.db)
                .await;
            if let Err(error) = released {
                tracing::error!(%call_id, "could not release the confirmation SMS claim: {error}");
            }
        }
    }
}

/// Texts a patient at the number on their record (the one they entered on the
/// form) and adds the text to their message thread. `what` names the text in
/// the logs. Runs as its own task and never fails: every outcome is only logged.
pub async fn text_patient(
    state: AppState,
    call_id: Uuid,
    patient_id: Uuid,
    phone: String,
    body: String,
    what: &'static str,
) {
    let Some(config) = &state.config.sms else {
        tracing::info!(%call_id, "{what} SMS skipped: SMS_ENABLED is not true");
        return;
    };
    let Some(to) = normalise_uk_mobile(&phone) else {
        tracing::info!(%call_id, "{what} SMS skipped: the patient's number is not a UK mobile");
        return;
    };
    match send_sms(&state.http, config, &to, &body).await {
        Ok(sent) => {
            tracing::info!(%call_id, to = %mask(&to), sid = %sent.sid, status = %sent.status, "{what} SMS sent");
            let saved = sqlx::query(
                "INSERT INTO messages (patient_id, direction, body) VALUES ($1, 'outbound', $2)",
            )
            .bind(patient_id)
            .bind(&body)
            .execute(&state.db)
            .await;
            match saved {
                // Lets an open patient page show the text straight away.
                Ok(_) => {
                    let _ = state.events.send(AppEvent::Message { patient_id });
                }
                Err(error) => {
                    tracing::warn!(%call_id, "{what} SMS sent but not added to the thread: {error}");
                }
            }
        }
        Err(error) => {
            tracing::error!(%call_id, to = %mask(&to), "{what} SMS failed: {error}");
        }
    }
}

/// `cargo run -- sms-test`: sends one real text to `TEST_SMS_TO` and prints the result.
pub async fn manual_check() -> anyhow::Result<()> {
    let to = env::var("TEST_SMS_TO")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| anyhow::anyhow!("TEST_SMS_TO is not set: refusing to send a test text"))?;
    let config = SmsConfig::from_env()?
        .ok_or_else(|| anyhow::anyhow!("SMS_ENABLED is not true: nothing would be sent"))?;
    let to = normalise_uk_mobile(&to)
        .ok_or_else(|| anyhow::anyhow!("TEST_SMS_TO is not a UK mobile number"))?;

    match send_sms(&reqwest::Client::new(), &config, &to, CONFIRMATION_BODY).await {
        Ok(sent) => {
            println!(
                "Twilio accepted the message to {} from {:?}: sid {}, status {}",
                mask(&to),
                config.sender_id,
                sent.sid,
                sent.status
            );
            Ok(())
        }
        Err(error) => anyhow::bail!("Twilio did not accept the message: {error}"),
    }
}

#[cfg(test)]
pub mod tests {
    use std::{
        collections::HashMap,
        sync::{Arc, Mutex},
    };

    use axum::{Form, Json, Router, http::StatusCode, routing::post};
    use serde_json::{Value, json};

    use super::*;

    /// A stand-in for Twilio on a local port. Records every form it is sent.
    pub struct MockTwilio {
        pub url: String,
        pub requests: Arc<Mutex<Vec<HashMap<String, String>>>>,
    }

    impl MockTwilio {
        pub async fn start(status: StatusCode, body: Value, delay: Duration) -> Self {
            let requests = Arc::new(Mutex::new(Vec::new()));
            let seen = requests.clone();
            let app = Router::new().route(
                "/2010-04-01/Accounts/{sid}/Messages.json",
                post(move |Form(form): Form<HashMap<String, String>>| {
                    let seen = seen.clone();
                    let body = body.clone();
                    async move {
                        seen.lock().unwrap().push(form);
                        tokio::time::sleep(delay).await;
                        (status, Json(body))
                    }
                }),
            );
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let url = format!("http://{}", listener.local_addr().unwrap());
            tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
            Self { url, requests }
        }

        pub async fn accepting() -> Self {
            let body = json!({ "sid": "SM123", "status": "queued" });
            Self::start(StatusCode::CREATED, body, Duration::ZERO).await
        }

        pub fn config(&self) -> SmsConfig {
            SmsConfig {
                account_sid: "ACtest".into(),
                username: "SKtest".into(),
                password: "secret".into(),
                sender_id: "Apollo".into(),
                api_url: self.url.clone(),
                timeout: Duration::from_millis(300),
            }
        }

        pub fn count(&self) -> usize {
            self.requests.lock().unwrap().len()
        }
    }

    #[test]
    fn normalises_uk_mobiles() {
        for raw in [
            "07700 900206",
            "+44 7700 900206",
            "447700900206",
            "+447700900206",
            "00447700900206",
            "+44 (0)7700 900206",
            "07700-900-206",
        ] {
            assert_eq!(normalise_uk_mobile(raw).as_deref(), Some("+447700900206"), "{raw}");
        }
    }

    #[test]
    fn rejects_numbers_that_are_not_uk_mobiles() {
        for raw in [
            "",
            "anonymous",
            "0114 271 7800",   // UK landline
            "+1 415 555 2671", // US
            "+33 6 12 34 56 78",
            "07700 90020",   // too short
            "07700 9002066", // too long
            "07012 345678",  // personal number, not a mobile
            "07700 900206 ext 2",
            "+44+7700900206",
        ] {
            assert_eq!(normalise_uk_mobile(raw), None, "{raw}");
        }
    }

    #[test]
    fn masks_all_but_the_last_three_digits() {
        assert_eq!(mask("+447700900206"), "***206");
        assert_eq!(mask("anonymous"), "***");
    }

    #[test]
    fn the_booked_text_gives_the_appointment_in_uk_time() {
        use chrono::TimeZone;
        // 29 June is in British Summer Time, an hour ahead of UTC.
        let starts_at = Utc.with_ymd_and_hms(2026, 6, 29, 11, 0, 0).unwrap();
        let ends_at = Utc.with_ymd_and_hms(2026, 6, 29, 13, 0, 0).unwrap();
        let link = "https://apollo.test/reschedule/abc";
        assert_eq!(
            booked_body(starts_at, ends_at, "Aisha Rahman", link),
            "Your appointment is booked with Aisha Rahman.\n\nMonday 29 June, 12:00 to 14:00\n\n\
             Need to change it? Reschedule here:\nhttps://apollo.test/reschedule/abc"
        );
        assert_eq!(
            moved_body(starts_at, ends_at, "Aisha Rahman", link),
            "Your appointment with Aisha Rahman has been moved.\n\nMonday 29 June, 12:00 to 14:00\n\n\
             Need to change it again? Reschedule here:\nhttps://apollo.test/reschedule/abc"
        );
    }

    #[test]
    fn validates_sender_ids() {
        assert!(valid_sender_id("Apollo"));
        assert!(valid_sender_id("Dental 24"));
        assert!(!valid_sender_id("12345"));
        assert!(!valid_sender_id("Apollo Dental"));
        assert!(!valid_sender_id("Apollo!"));
    }

    #[tokio::test]
    async fn sends_the_expected_form() {
        let twilio = MockTwilio::accepting().await;
        let sent = send_sms(
            &reqwest::Client::new(),
            &twilio.config(),
            "+447700900206",
            CONFIRMATION_BODY,
        )
        .await
        .unwrap();

        assert_eq!((sent.sid.as_str(), sent.status.as_str()), ("SM123", "queued"));
        let requests = twilio.requests.lock().unwrap();
        assert_eq!(requests.len(), 1);
        assert_eq!(requests[0]["To"], "+447700900206");
        assert_eq!(requests[0]["From"], "Apollo");
        assert_eq!(requests[0]["Body"], CONFIRMATION_BODY);
    }

    #[tokio::test]
    async fn reports_a_twilio_error_code() {
        let body = json!({ "code": 21612, "message": "cannot route to +447700900206", "status": 400 });
        let twilio = MockTwilio::start(StatusCode::BAD_REQUEST, body, Duration::ZERO).await;
        let error =
            send_sms(&reqwest::Client::new(), &twilio.config(), "+447700900206", "Hello")
                .await
                .unwrap_err();

        assert!(matches!(error, SmsError::Twilio { http_status: 400, code: Some(21612) }));
        assert!(!error.to_string().contains("7700"), "the number must not reach the logs");
    }

    #[tokio::test]
    async fn gives_up_when_twilio_is_slow() {
        let body = json!({ "sid": "SM123", "status": "queued" });
        let twilio = MockTwilio::start(StatusCode::CREATED, body, Duration::from_secs(3)).await;
        let error =
            send_sms(&reqwest::Client::new(), &twilio.config(), "+447700900206", "Hello")
                .await
                .unwrap_err();

        assert!(matches!(error, SmsError::Transport(_)));
        assert!(error.to_string().contains("timed out"));
    }
}

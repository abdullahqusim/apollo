//! Text messages with a patient.
//!
//! Messages staff type here are saved but not sent. Of the texts that really go
//! out (see `sms.rs`), only the "you're registered" one is to someone who is a
//! patient, so it is the only one added to a thread.

use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{AppState, events::AppEvent};

type ApiError = (StatusCode, String);

#[derive(Serialize, sqlx::FromRow)]
pub struct Message {
    id: Uuid,
    patient_id: Uuid,
    /// `outbound` (staff to patient) or `inbound` (patient to staff).
    direction: String,
    body: String,
    created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct NewMessage {
    body: String,
}

fn db_error(error: sqlx::Error) -> ApiError {
    match error.as_database_error().and_then(|db| db.code()) {
        // foreign_key_violation: no such patient.
        Some(code) if code == "23503" => {
            (StatusCode::NOT_FOUND, "No patient with that ID.".into())
        }
        _ => (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()),
    }
}

/// Oldest first, the order a conversation is read in.
pub async fn list(
    State(state): State<AppState>,
    Path(patient_id): Path<Uuid>,
) -> Result<Json<Vec<Message>>, ApiError> {
    let messages = sqlx::query_as(
        "SELECT id, patient_id, direction, body, created_at FROM messages
         WHERE patient_id = $1 ORDER BY created_at",
    )
    .bind(patient_id)
    .fetch_all(&state.db)
    .await
    .map_err(db_error)?;
    Ok(Json(messages))
}

/// Saves a message from staff to the patient. It is not sent anywhere yet.
pub async fn create(
    State(state): State<AppState>,
    Path(patient_id): Path<Uuid>,
    Json(body): Json<NewMessage>,
) -> Result<(StatusCode, Json<Message>), ApiError> {
    let text = body.body.trim();
    if text.is_empty() {
        return Err((StatusCode::BAD_REQUEST, "Message is empty.".into()));
    }
    let message = sqlx::query_as(
        "INSERT INTO messages (patient_id, direction, body) VALUES ($1, 'outbound', $2)
         RETURNING id, patient_id, direction, body, created_at",
    )
    .bind(patient_id)
    .bind(text)
    .fetch_one(&state.db)
    .await
    .map_err(db_error)?;
    // Lets the same patient's page, open elsewhere, show it straight away.
    let _ = state.events.send(AppEvent::Message { patient_id });
    Ok((StatusCode::CREATED, Json(message)))
}

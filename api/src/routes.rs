use std::convert::Infallible;

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    response::sse::{Event, KeepAlive, Sse},
    routing::{get, post},
};
use futures_util::{Stream, StreamExt};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio_stream::wrappers::BroadcastStream;
use uuid::Uuid;

use crate::{
    AppState, appointments, booking, calls, chart, history, events::AppEvent, messages, patients, register, students, summary,
    triage, xrays,
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/health", get(health))
        .route("/events", get(events))
        .route("/triage/fake", post(fake_triage))
        .route("/targets", get(students::list_targets))
        .route("/calls", get(calls::list).post(calls::post_call_webhook))
        .route("/calls/{id}/approve", post(calls::approve))
        .route("/calls/{id}/reject", post(calls::reject))
        .route("/register/{token}", get(register::get).post(register::submit))
        .route("/book/{token}", get(booking::get).post(booking::book))
        .route("/reschedule/{token}", get(booking::get_move).post(booking::move_to))
        .route("/appointments", get(appointments::list).post(appointments::create))
        .route(
            "/appointments/{id}",
            get(appointments::get).put(appointments::update).delete(appointments::delete),
        )
        .route("/appointments/{id}/notes", axum::routing::put(appointments::set_notes))
        .route("/appointments/{id}/intake", axum::routing::put(appointments::set_intake))
        .route("/appointments/{id}/sign", post(appointments::sign))
        .route("/appointments/{id}/summary", get(summary::get))
        .route("/patients/{id}/history", get(history::get).put(history::set))
        .route(
            "/patients/{id}/xrays",
            get(xrays::list)
                .post(xrays::upload)
                // An image is far bigger than the default limit for a request body.
                .layer(axum::extract::DefaultBodyLimit::max(xrays::MAX_BYTES)),
        )
        .route("/xrays/{id}/image", get(xrays::image))
        .route("/xrays/{id}/analyse", post(xrays::analyse))
        .route("/xrays/{id}", axum::routing::delete(xrays::delete))
        .route("/patients/{id}/chart", get(chart::list))
        .route("/patients/{id}/chart/{tooth}", axum::routing::put(chart::set))
        .route(
            "/patients/{id}/messages",
            get(messages::list).post(messages::create),
        )
        .route("/patients", get(patients::list).post(patients::create))
        .route(
            "/patients/{id}",
            get(patients::get).put(patients::update).delete(patients::delete),
        )
        .route("/students", get(students::list).post(students::create))
        .route(
            "/students/{id}",
            get(students::get).put(students::update).delete(students::delete),
        )
}

type ApiError = (StatusCode, String);

fn internal(error: impl std::fmt::Display) -> ApiError {
    (StatusCode::INTERNAL_SERVER_ERROR, error.to_string())
}

async fn health(State(state): State<AppState>) -> Result<Json<Value>, ApiError> {
    sqlx::query("SELECT 1").execute(&state.db).await.map_err(internal)?;
    Ok(Json(json!({ "ok": true, "model": state.config.triage_model })))
}

/// The dashboard's one-way live feed.
async fn events(
    State(state): State<AppState>,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let stream = BroadcastStream::new(state.events.subscribe()).filter_map(|message| async {
        // A lagged subscriber just skips what it missed.
        let event = message.ok()?;
        let data = serde_json::to_string(&event).ok()?;
        Some(Ok(Event::default().event(event.name()).data(data)))
    });
    Sse::new(stream).keep_alive(KeepAlive::default())
}

#[derive(Deserialize)]
struct FakeTriage {
    transcript: String,
    /// The patient the call is for, if known.
    #[serde(default)]
    patient_id: Option<Uuid>,
}

/// Step 1 of the demo path: triage a pasted transcript without a phone call.
async fn fake_triage(
    State(state): State<AppState>,
    Json(body): Json<FakeTriage>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let call_id: Uuid = sqlx::query_scalar(
        "INSERT INTO calls (transcript, patient_id, status, ended_at, summary_started_at)
         VALUES ($1, $2, 'ended', now(), now()) RETURNING id",
    )
    .bind(&body.transcript)
    .bind(body.patient_id)
    .fetch_one(&state.db)
    .await
    .map_err(internal)?;

    let _ = state.events.send(AppEvent::Call {
        call_id,
        kind: "fake_transcript".into(),
        detail: format!("{} characters", body.transcript.chars().count()),
    });

    // Triage streams over /events; this request returns straight away.
    tokio::spawn(triage::run(state, call_id, body.transcript));

    Ok((StatusCode::ACCEPTED, Json(json!({ "call_id": call_id }))))
}

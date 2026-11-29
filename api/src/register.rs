//! Self-registration: the caller creates their own patient record.
//!
//! When a clinician approves a call, the caller is texted a link to the web
//! app's `/register/<token>` page. That page's server talks to these two routes.
//! The token is random, known only to the caller and staff, and stops working
//! once the record exists.

use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};
use serde::Serialize;
use uuid::Uuid;

use crate::{
    AppState,
    allocation::{self, Candidate},
    events::AppEvent,
    patients::{PatientFields, db_error},
    sms,
};

type ApiError = (StatusCode, String);

#[derive(Serialize)]
pub struct Registration {
    /// True once the form has been completed; it cannot be submitted again.
    done: bool,
    /// The number the call came from, to pre-fill the form.
    phone: Option<String>,
}

/// What a completed registration answers with.
#[derive(Serialize)]
pub struct Registered {
    /// True when a student was assigned, so `/book/<token>` will offer slots.
    can_book: bool,
}

fn internal(error: sqlx::Error) -> ApiError {
    (StatusCode::INTERNAL_SERVER_ERROR, error.to_string())
}

/// The call a token belongs to: its ID, the caller's number (the one they gave,
/// otherwise the one they called from), and the patient
/// already linked to it (set once the form has been completed).
async fn find_call(
    state: &AppState,
    token: &str,
) -> Result<(Uuid, Option<String>, Option<Uuid>), ApiError> {
    sqlx::query_as("SELECT id, COALESCE(contact_phone, caller_phone), patient_id FROM calls
         WHERE registration_token = $1")
        .bind(token)
        .fetch_optional(&state.db)
        .await
        .map_err(internal)?
        .ok_or_else(|| (StatusCode::NOT_FOUND, "This link is not valid.".into()))
}

/// `GET /register/{token}`
pub async fn get(
    State(state): State<AppState>,
    Path(token): Path<String>,
) -> Result<Json<Registration>, ApiError> {
    let (_, caller_phone, patient_id) = find_call(&state, &token).await?;
    let done = patient_id.is_some();
    Ok(Json(Registration { done, phone: caller_phone.filter(|_| !done) }))
}

/// `POST /register/{token}`: creates the patient and links them to the call.
pub async fn submit(
    State(state): State<AppState>,
    Path(token): Path<String>,
    Json(body): Json<PatientFields>,
) -> Result<(StatusCode, Json<Registered>), ApiError> {
    let (call_id, _, patient_id) = find_call(&state, &token).await?;
    let already_done = || (StatusCode::CONFLICT, "We already have your details.".to_string());
    if patient_id.is_some() {
        return Err(already_done());
    }

    // The confirmation text goes to this number, so it has to be one we can text.
    if sms::normalise_uk_mobile(&body.phone).is_none() {
        return Err((
            StatusCode::BAD_REQUEST,
            "Enter a UK mobile number, for example 07700 900123.".into(),
        ));
    }

    // The same checks staff-entered patients go through. A caller cannot
    // assign themselves to a student: the rules in `allocation.rs` do that.
    let fields = PatientFields { student_id: None, ..body }.validated()?;

    // One transaction: the patient exists only if the call was linked to them.
    let mut tx = state.db.begin().await.map_err(internal)?;

    // Assign a student from what the call was about and where the students
    // stand against their targets. No students means the patient is unassigned.
    let category: Option<String> = sqlx::query_scalar("SELECT category FROM calls WHERE id = $1")
        .bind(call_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(internal)?;
    let students: Vec<Candidate> = sqlx::query_as(allocation::CANDIDATES_SQL)
        .bind(&category)
        .fetch_all(&mut *tx)
        .await
        .map_err(internal)?;
    let assigned = allocation::choose(category.as_deref(), &students);

    let patient_id: Uuid = sqlx::query_scalar(
        "INSERT INTO patients
             (name, date_of_birth, sex, phone, email, address, availability, student_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id",
    )
    .bind(&fields.name)
    .bind(fields.date_of_birth)
    .bind(&fields.sex)
    .bind(&fields.phone)
    .bind(&fields.email)
    .bind(&fields.address)
    .bind(&fields.availability)
    .bind(assigned.as_ref().map(|(student_id, _)| *student_id))
    .fetch_one(&mut *tx)
    .await
    .map_err(|error| match db_error(error) {
        (StatusCode::CONFLICT, _) => (
            StatusCode::CONFLICT,
            "We already have a record with that phone number. Please call us so we can update it."
                .to_string(),
        ),
        other => other,
    })?;
    let linked = sqlx::query("UPDATE calls SET patient_id = $1 WHERE id = $2 AND patient_id IS NULL")
        .bind(patient_id)
        .bind(call_id)
        .execute(&mut *tx)
        .await
        .map_err(internal)?
        .rows_affected()
        == 1;
    if !linked {
        // Submitted twice at once: the other request won, so this patient is dropped.
        return Err(already_done());
    }
    tx.commit().await.map_err(internal)?;

    tracing::info!(%call_id, "patient registered from the texted link");
    // With a student assigned, the patient goes straight on to book, and is
    // texted once they have (see `booking.rs`). Otherwise they are told now.
    let can_book = assigned.is_some();
    if !can_book {
        tokio::spawn(sms::text_patient(
            state.clone(),
            call_id,
            patient_id,
            fields.phone,
            sms::REGISTERED_BODY.to_string(),
            "registration confirmation",
        ));
    }
    let _ = state.events.send(AppEvent::Call {
        call_id,
        kind: "patient_registered".into(),
        detail: "the caller completed the form".into(),
    });
    match assigned {
        Some((student_id, basis)) => {
            tracing::info!(%call_id, student_id, "patient assigned to a student: {basis}");
            let _ = state.events.send(AppEvent::Call {
                call_id,
                kind: "student_assigned".into(),
                detail: format!("student {student_id}: {basis}"),
            });
        }
        None => tracing::warn!(%call_id, "patient left unassigned: there are no students"),
    }
    Ok((StatusCode::CREATED, Json(Registered { can_book })))
}

//! Appointments: a patient seen by their assigned student for a stretch of time.

use std::collections::BTreeMap;

use axum::{
    Json,
    extract::{Path, Query, State},
    http::StatusCode,
};
use chrono::{DateTime, Datelike, Duration, NaiveTime, Utc, Weekday};
use chrono_tz::Europe::London;
use serde::{Deserialize, Serialize};
use sqlx::types::Json as Jsonb;
use uuid::Uuid;

use crate::{AppState, targets};

type ApiError = (StatusCode, String);

/// Clinic hours, in UK local time.
pub const OPENS: NaiveTime = NaiveTime::from_hms_opt(9, 0, 0).unwrap();
pub const CLOSES: NaiveTime = NaiveTime::from_hms_opt(17, 0, 0).unwrap();

const STATUSES: [&str; 5] =
    ["scheduled", "in_progress", "completed", "did_not_attend", "cancelled"];

#[derive(Serialize, sqlx::FromRow)]
pub struct Appointment {
    id: Uuid,
    patient_id: Uuid,
    patient_name: String,
    student_id: i32,
    student_name: String,
    clinic_bay: i32,
    starts_at: DateTime<Utc>,
    ends_at: DateTime<Utc>,
    status: String,
    /// What the student wrote up for this visit.
    notes: String,
    /// Why the patient came, as picked at intake.
    reasons: Vec<String>,
    /// Their answers about their dental health, question to answer.
    dental_health: Jsonb<BTreeMap<String, String>>,
    /// Each clinical target assessed in the visit: `pass` or `not_yet`.
    outcomes: Jsonb<BTreeMap<String, String>>,
    /// The supervisor who signed the visit off, once one has.
    signed_by: Option<String>,
    signed_at: Option<DateTime<Utc>>,
}

#[derive(Deserialize)]
pub struct Intake {
    reasons: Vec<String>,
    dental_health: BTreeMap<String, String>,
}

#[derive(Deserialize)]
pub struct SignOff {
    outcomes: BTreeMap<String, String>,
    signed_by: String,
}

#[derive(Deserialize)]
pub struct Notes {
    notes: String,
}

#[derive(Deserialize)]
pub struct Filter {
    /// Only appointments that end after this time.
    from: Option<DateTime<Utc>>,
    /// Only appointments that start before this time.
    to: Option<DateTime<Utc>>,
    student_id: Option<i32>,
    patient_id: Option<Uuid>,
}

#[derive(Deserialize)]
pub struct NewAppointment {
    patient_id: Uuid,
    starts_at: DateTime<Utc>,
    duration_minutes: i64,
}

#[derive(Deserialize)]
pub struct AppointmentEdit {
    starts_at: DateTime<Utc>,
    duration_minutes: i64,
    status: String,
}

fn bad(message: &str) -> ApiError {
    (StatusCode::BAD_REQUEST, message.to_string())
}

fn not_found() -> ApiError {
    (StatusCode::NOT_FOUND, "No appointment with that ID.".into())
}

fn db_error(error: sqlx::Error) -> ApiError {
    let conflict = |message: &str| (StatusCode::CONFLICT, message.to_string());
    if let Some(db) = error.as_database_error() {
        // exclusion_violation: one of the no-overlap rules.
        if db.code().as_deref() == Some("23P01") {
            return match db.constraint() {
                Some("appointments_student_no_overlap") => {
                    conflict("The student already has an appointment at that time.")
                }
                _ => conflict("The patient already has an appointment at that time."),
            };
        }
    }
    (StatusCode::INTERNAL_SERVER_ERROR, error.to_string())
}

/// Checks the time is inside clinic hours on a day the patient can attend, and
/// returns when the appointment ends.
fn check_time(
    starts_at: DateTime<Utc>,
    duration_minutes: i64,
    availability: &[String],
) -> Result<DateTime<Utc>, ApiError> {
    if !(15..=240).contains(&duration_minutes) {
        return Err(bad("Length must be between 15 minutes and 4 hours."));
    }
    // Everything sits on a 15-minute grid.
    if duration_minutes % 15 != 0 || starts_at.timestamp() % 900 != 0 {
        return Err(bad("Appointments must start on, and last, a multiple of 15 minutes."));
    }
    let ends_at = starts_at + Duration::minutes(duration_minutes);
    let start = starts_at.with_timezone(&London);
    let end = ends_at.with_timezone(&London);

    let day = match start.weekday() {
        Weekday::Mon => "mon",
        Weekday::Tue => "tue",
        Weekday::Wed => "wed",
        Weekday::Thu => "thu",
        Weekday::Fri => "fri",
        _ => return Err(bad("The clinic is closed at weekends.")),
    };
    if start.time() < OPENS || end.time() > CLOSES || end.date_naive() != start.date_naive() {
        return Err(bad("Appointments must be between 09:00 and 17:00."));
    }
    if !availability.iter().any(|available| available == day) {
        return Err(bad("The patient is not available on that day."));
    }
    Ok(ends_at)
}

async fn fetch(state: &AppState, id: Uuid) -> Result<Appointment, ApiError> {
    sqlx::query_as(
        "SELECT a.id, a.patient_id, p.name AS patient_name, a.student_id, s.name AS student_name,
                s.clinic_bay, a.starts_at, a.ends_at, a.status, a.notes, a.reasons,
                a.dental_health, a.outcomes, a.signed_by, a.signed_at
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN students s ON s.id = a.student_id
         WHERE a.id = $1",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(db_error)?
    .ok_or_else(not_found)
}

pub async fn list(
    State(state): State<AppState>,
    Query(filter): Query<Filter>,
) -> Result<Json<Vec<Appointment>>, ApiError> {
    let appointments = sqlx::query_as(
        "SELECT a.id, a.patient_id, p.name AS patient_name, a.student_id, s.name AS student_name,
                s.clinic_bay, a.starts_at, a.ends_at, a.status, a.notes, a.reasons,
                a.dental_health, a.outcomes, a.signed_by, a.signed_at
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN students s ON s.id = a.student_id
         WHERE ($1::timestamptz IS NULL OR a.ends_at > $1)
           AND ($2::timestamptz IS NULL OR a.starts_at < $2)
           AND ($3::int IS NULL OR a.student_id = $3)
           AND ($4::uuid IS NULL OR a.patient_id = $4)
         ORDER BY a.starts_at",
    )
    .bind(filter.from)
    .bind(filter.to)
    .bind(filter.student_id)
    .bind(filter.patient_id)
    .fetch_all(&state.db)
    .await
    .map_err(db_error)?;
    Ok(Json(appointments))
}

pub async fn create(
    State(state): State<AppState>,
    Json(body): Json<NewAppointment>,
) -> Result<(StatusCode, Json<Appointment>), ApiError> {
    let patient: Option<(Option<i32>, Vec<String>)> =
        sqlx::query_as("SELECT student_id, availability FROM patients WHERE id = $1")
            .bind(body.patient_id)
            .fetch_optional(&state.db)
            .await
            .map_err(db_error)?;
    let (student_id, availability) = patient.ok_or_else(|| bad("No patient with that ID."))?;
    // The appointment is always with the patient's assigned student.
    let student_id =
        student_id.ok_or_else(|| bad("Assign this patient to a student before booking."))?;
    let ends_at = check_time(body.starts_at, body.duration_minutes, &availability)?;

    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO appointments (patient_id, student_id, starts_at, ends_at)
         VALUES ($1, $2, $3, $4) RETURNING id",
    )
    .bind(body.patient_id)
    .bind(student_id)
    .bind(body.starts_at)
    .bind(ends_at)
    .fetch_one(&state.db)
    .await
    .map_err(db_error)?;

    Ok((StatusCode::CREATED, Json(fetch(&state, id).await?)))
}

/// `GET /appointments/{id}`
pub async fn get(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Appointment>, ApiError> {
    Ok(Json(fetch(&state, id).await?))
}

/// Why an edit to a visit's own record changed nothing: there is no such visit,
/// or it is closed. A visit closes when it is signed off, or when it never
/// happened (cancelled, or the patient did not attend).
async fn closed_or_missing(state: &AppState, id: Uuid) -> ApiError {
    match fetch(state, id).await {
        Ok(_) => (
            StatusCode::CONFLICT,
            "This visit is closed and can no longer be changed.".into(),
        ),
        Err(error) => error,
    }
}

/// Only an open visit matches this, so the UPDATEs below leave closed ones alone.
const OPEN: &str = "signed_at IS NULL AND status NOT IN ('cancelled', 'did_not_attend')";

/// `PUT /appointments/{id}/notes`: saves the write-up for the visit, leaving
/// its time and status alone.
pub async fn set_notes(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<Notes>,
) -> Result<Json<Appointment>, ApiError> {
    if body.notes.chars().count() > 10_000 {
        return Err(bad("Notes can be at most 10,000 characters."));
    }
    let result = sqlx::query(sqlx::AssertSqlSafe(format!(
        "UPDATE appointments SET notes = $2 WHERE id = $1 AND {OPEN}"
    )))
    .bind(id)
    .bind(body.notes.trim())
    .execute(&state.db)
    .await
    .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err(closed_or_missing(&state, id).await);
    }
    Ok(Json(fetch(&state, id).await?))
}

/// `PUT /appointments/{id}/intake`: why the patient came and their dental
/// health answers. The lists of reasons and questions live in the web app, so
/// this only checks sizes.
pub async fn set_intake(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<Intake>,
) -> Result<Json<Appointment>, ApiError> {
    let short = |text: &str| !text.trim().is_empty() && text.chars().count() <= 80;
    if body.reasons.len() > 20 || !body.reasons.iter().all(|reason| short(reason)) {
        return Err(bad("Reasons must be up to 20 short phrases."));
    }
    if body.dental_health.len() > 20
        || !body.dental_health.iter().all(|(question, answer)| short(question) && short(answer))
    {
        return Err(bad("Dental health answers must be up to 20 short phrases."));
    }
    let result = sqlx::query(sqlx::AssertSqlSafe(format!(
        "UPDATE appointments SET reasons = $2, dental_health = $3 WHERE id = $1 AND {OPEN}"
    )))
    .bind(id)
    .bind(&body.reasons)
    .bind(Jsonb(&body.dental_health))
    .execute(&state.db)
    .await
    .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err(closed_or_missing(&state, id).await);
    }
    Ok(Json(fetch(&state, id).await?))
}

/// Checks a sign-off: every target is a real one, graded `pass` or `not_yet`,
/// and a supervisor is named. Returns the supervisor's name, trimmed.
fn check_sign_off(body: &SignOff) -> Result<String, ApiError> {
    for (target, grade) in &body.outcomes {
        if !targets::is_known(target) {
            return Err(bad("Unknown clinical target."));
        }
        if grade != "pass" && grade != "not_yet" {
            return Err(bad("A target is graded pass or not_yet."));
        }
    }
    let signed_by = body.signed_by.trim();
    if signed_by.is_empty() || signed_by.chars().count() > 80 {
        return Err(bad("Choose the supervisor signing the visit off."));
    }
    Ok(signed_by.to_string())
}

/// `POST /appointments/{id}/sign`: a supervisor signs the visit off. It is
/// marked completed, and every target graded `pass` adds one to the student's
/// graded passes, which is what decides who gets the next patient. A visit can
/// be signed once.
pub async fn sign(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<SignOff>,
) -> Result<Json<Appointment>, ApiError> {
    let signed_by = check_sign_off(&body)?;

    // One transaction: the passes move only if the visit was signed.
    let mut tx = state.db.begin().await.map_err(db_error)?;
    let student_id: Option<i32> = sqlx::query_scalar(
        "UPDATE appointments
         SET outcomes = $2, signed_by = $3, signed_at = now(), status = 'completed'
         WHERE id = $1 AND signed_at IS NULL AND status NOT IN ('cancelled', 'did_not_attend')
         RETURNING student_id",
    )
    .bind(id)
    .bind(Jsonb(&body.outcomes))
    .bind(&signed_by)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_error)?;
    let Some(student_id) = student_id else {
        // Either there is no such visit, or it cannot be signed (again).
        drop(tx);
        fetch(&state, id).await?;
        return Err((
            StatusCode::CONFLICT,
            "This visit is closed: it has been signed, was cancelled, or the patient did not attend."
                .into(),
        ));
    };
    for target in body.outcomes.iter().filter(|(_, grade)| *grade == "pass").map(|(target, _)| target) {
        sqlx::query(
            "UPDATE students
             SET passes = jsonb_set(passes, ARRAY[$2], to_jsonb(COALESCE((passes->>$2)::int, 0) + 1))
             WHERE id = $1",
        )
        .bind(student_id)
        .bind(target)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    }
    tx.commit().await.map_err(db_error)?;

    tracing::info!(appointment_id = %id, student_id, %signed_by, "visit signed off");
    Ok(Json(fetch(&state, id).await?))
}

/// Moves an appointment, changes its length, or changes its status.
pub async fn update(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<AppointmentEdit>,
) -> Result<Json<Appointment>, ApiError> {
    if !STATUSES.contains(&body.status.as_str()) {
        return Err(bad("Unknown appointment status."));
    }
    let availability: Option<Vec<String>> = sqlx::query_scalar(
        "SELECT p.availability FROM appointments a JOIN patients p ON p.id = a.patient_id
         WHERE a.id = $1",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(db_error)?;
    let availability = availability.ok_or_else(not_found)?;
    let ends_at = check_time(body.starts_at, body.duration_minutes, &availability)?;

    sqlx::query("UPDATE appointments SET starts_at = $2, ends_at = $3, status = $4 WHERE id = $1")
        .bind(id)
        .bind(body.starts_at)
        .bind(ends_at)
        .bind(&body.status)
        .execute(&state.db)
        .await
        .map_err(db_error)?;

    Ok(Json(fetch(&state, id).await?))
}

pub async fn delete(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM appointments WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await
        .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err(not_found());
    }
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sign_off(outcomes: &[(&str, &str)], signed_by: &str) -> SignOff {
        SignOff {
            outcomes: outcomes.iter().map(|(t, g)| (t.to_string(), g.to_string())).collect(),
            signed_by: signed_by.to_string(),
        }
    }

    #[test]
    fn a_sign_off_names_real_targets_valid_grades_and_a_supervisor() {
        let ok = sign_off(&[("fillings", "pass"), ("injections", "not_yet")], " Dr Okafor ");
        assert_eq!(check_sign_off(&ok).unwrap(), "Dr Okafor");
        // Nothing assessed is allowed: not every visit counts towards a target.
        assert!(check_sign_off(&sign_off(&[], "Dr Okafor")).is_ok());

        assert!(check_sign_off(&sign_off(&[("whitening", "pass")], "Dr Okafor")).is_err());
        assert!(check_sign_off(&sign_off(&[("fillings", "excellent")], "Dr Okafor")).is_err());
        assert!(check_sign_off(&sign_off(&[("fillings", "pass")], "  ")).is_err());
    }
}

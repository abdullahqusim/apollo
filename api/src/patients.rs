//! Patients. Synthetic data only: never store real patient records.

use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::AppState;

type ApiError = (StatusCode, String);

pub const SEXES: [&str; 4] = ["male", "female", "other", "prefer_not_to_say"];

/// Weekdays a patient can attend.
pub const DAYS: [&str; 5] = ["mon", "tue", "wed", "thu", "fri"];

#[derive(Serialize, sqlx::FromRow)]
pub struct Patient {
    id: Uuid,
    name: String,
    date_of_birth: NaiveDate,
    sex: String,
    phone: String,
    email: Option<String>,
    address: String,
    /// Weekdays the patient can attend, e.g. `mon`.
    availability: Vec<String>,
    /// The student this patient is assigned to, if any.
    student_id: Option<i32>,
    created_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct PatientFields {
    pub name: String,
    pub date_of_birth: NaiveDate,
    pub sex: String,
    pub phone: String,
    #[serde(default)]
    pub email: Option<String>,
    pub address: String,
    #[serde(default)]
    pub availability: Vec<String>,
    #[serde(default)]
    pub student_id: Option<i32>,
}

impl PatientFields {
    /// Trims the text fields and checks them. A blank email becomes "no email".
    pub fn validated(mut self) -> Result<Self, ApiError> {
        let bad = |message: &str| (StatusCode::BAD_REQUEST, message.to_string());

        self.name = self.name.trim().to_string();
        self.phone = self.phone.trim().to_string();
        self.address = self.address.trim().to_string();
        self.email = self
            .email
            .map(|email| email.trim().to_string())
            .filter(|email| !email.is_empty());

        if self.name.is_empty() || self.phone.is_empty() || self.address.is_empty() {
            return Err(bad("Name, phone and address are required."));
        }
        if !SEXES.contains(&self.sex.as_str()) {
            return Err(bad("Sex must be male, female, other or prefer_not_to_say."));
        }
        if self.date_of_birth > Utc::now().date_naive() {
            return Err(bad("Date of birth cannot be in the future."));
        }
        if let Some(unknown) = self.availability.iter().find(|day| !DAYS.contains(&day.as_str())) {
            return Err(bad(&format!("Unknown availability day: {unknown}")));
        }
        // Store days once each, in week order.
        self.availability = DAYS
            .iter()
            .filter(|day| self.availability.iter().any(|chosen| chosen == *day))
            .map(|day| day.to_string())
            .collect();
        if self.availability.is_empty() {
            return Err(bad("Choose at least one available day."));
        }
        if self.email.as_deref().is_some_and(|email| !email.contains('@')) {
            return Err(bad("Email is not valid."));
        }
        Ok(self)
    }
}

pub fn db_error(error: sqlx::Error) -> ApiError {
    match error.as_database_error().and_then(|db| db.code()) {
        // unique_violation on phone
        Some(code) if code == "23505" => (
            StatusCode::CONFLICT,
            "A patient with that phone number already exists.".into(),
        ),
        // foreign_key_violation: the assigned student does not exist.
        Some(code) if code == "23503" => {
            (StatusCode::BAD_REQUEST, "No student with that ID.".into())
        }
        _ => (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()),
    }
}

fn not_found() -> ApiError {
    (StatusCode::NOT_FOUND, "No patient with that ID.".into())
}

pub async fn list(State(state): State<AppState>) -> Result<Json<Vec<Patient>>, ApiError> {
    let patients = sqlx::query_as(
        "SELECT id, name, date_of_birth, sex, phone, email, address, availability, student_id, created_at
         FROM patients ORDER BY name",
    )
    .fetch_all(&state.db)
    .await
    .map_err(db_error)?;
    Ok(Json(patients))
}

pub async fn get(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Patient>, ApiError> {
    sqlx::query_as(
        "SELECT id, name, date_of_birth, sex, phone, email, address, availability, student_id, created_at
         FROM patients WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(db_error)?
    .map(Json)
    .ok_or_else(not_found)
}

pub async fn create(
    State(state): State<AppState>,
    Json(body): Json<PatientFields>,
) -> Result<(StatusCode, Json<Patient>), ApiError> {
    let fields = body.validated()?;
    let patient = sqlx::query_as(
        "INSERT INTO patients (name, date_of_birth, sex, phone, email, address, student_id, availability)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, name, date_of_birth, sex, phone, email, address, availability, student_id, created_at",
    )
    .bind(fields.name)
    .bind(fields.date_of_birth)
    .bind(fields.sex)
    .bind(fields.phone)
    .bind(fields.email)
    .bind(fields.address)
    .bind(fields.student_id)
    .bind(fields.availability)
    .fetch_one(&state.db)
    .await
    .map_err(db_error)?;
    Ok((StatusCode::CREATED, Json(patient)))
}

pub async fn update(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<PatientFields>,
) -> Result<Json<Patient>, ApiError> {
    let fields = body.validated()?;
    sqlx::query_as(
        "UPDATE patients
         SET name = $2, date_of_birth = $3, sex = $4, phone = $5, email = $6, address = $7,
             student_id = $8, availability = $9
         WHERE id = $1
         RETURNING id, name, date_of_birth, sex, phone, email, address, availability, student_id, created_at",
    )
    .bind(id)
    .bind(fields.name)
    .bind(fields.date_of_birth)
    .bind(fields.sex)
    .bind(fields.phone)
    .bind(fields.email)
    .bind(fields.address)
    .bind(fields.student_id)
    .bind(fields.availability)
    .fetch_optional(&state.db)
    .await
    .map_err(db_error)?
    .map(Json)
    .ok_or_else(not_found)
}

pub async fn delete(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM patients WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await
        .map_err(|error| match error.as_database_error().and_then(|db| db.code()) {
            // foreign_key_violation: the patient still has appointments.
            Some(code) if code == "23503" => (
                StatusCode::CONFLICT,
                "This patient has appointments and cannot be deleted.".into(),
            ),
            _ => db_error(error),
        })?;
    if result.rows_affected() == 0 {
        return Err(not_found());
    }
    Ok(StatusCode::NO_CONTENT)
}

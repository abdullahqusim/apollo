use std::collections::HashMap;

use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};
use serde::{Deserialize, Serialize};
use sqlx::types::Json as Jsonb;

use crate::{
    AppState,
    targets::{self, TARGETS, Target},
};

type ApiError = (StatusCode, String);

#[derive(Serialize, sqlx::FromRow)]
pub struct Student {
    /// University student number.
    id: i32,
    name: String,
    /// Bay number, 1 to 50.
    clinic_bay: i32,
    year: i16,
    /// Graded passes per target. A missing target means 0.
    passes: Jsonb<HashMap<String, i32>>,
    focus: Vec<String>,
}

#[derive(Deserialize)]
pub struct NewStudent {
    id: i32,
    name: String,
    /// Bay number, 1 to 50.
    clinic_bay: i32,
    year: i16,
    #[serde(default)]
    passes: HashMap<String, i32>,
    #[serde(default)]
    focus: Vec<String>,
}

pub async fn list_targets() -> Json<&'static [Target]> {
    Json(&TARGETS)
}

pub async fn list(State(state): State<AppState>) -> Result<Json<Vec<Student>>, ApiError> {
    let students = sqlx::query_as(
        "SELECT id, name, clinic_bay, year, passes, focus::text[] AS focus
         FROM students ORDER BY name",
    )
        .fetch_all(&state.db)
        .await
        .map_err(|error| (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()))?;
    Ok(Json(students))
}

pub async fn get(
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> Result<Json<Student>, ApiError> {
    sqlx::query_as(
        "SELECT id, name, clinic_bay, year, passes, focus::text[] AS focus
         FROM students WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(|error| (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()))?
    .map(Json)
    .ok_or_else(|| not_found(id))
}

pub async fn create(
    State(state): State<AppState>,
    Json(body): Json<NewStudent>,
) -> Result<(StatusCode, Json<Student>), ApiError> {
    let bad = |message: &str| (StatusCode::BAD_REQUEST, message.to_string());

    let name = body.name.trim();
    let clinic_bay = body.clinic_bay;
    if !(1..=50).contains(&clinic_bay) {
        return Err((StatusCode::BAD_REQUEST, "Clinic bay must be between 1 and 50.".into()));
    }
    if name.is_empty() {
        return Err(bad("Name is required."));
    }
    if body.id <= 0 {
        return Err(bad("ID must be a positive number."));
    }
    if !(1..=5).contains(&body.year) {
        return Err(bad("Year must be between 1 and 5."));
    }
    if let Some(unknown) = body.focus.iter().chain(body.passes.keys()).find(|name| !targets::is_known(name)) {
        return Err(bad(&format!("Unknown clinical target: {unknown}")));
    }
    if body.passes.values().any(|count| *count < 0) {
        return Err(bad("Passes cannot be negative."));
    }

    let student = sqlx::query_as(
        "INSERT INTO students (id, name, clinic_bay, year, passes, focus)
         VALUES ($1, $2, $3, $4, $5, $6::text[]::clinical_target[])
         RETURNING id, name, clinic_bay, year, passes, focus::text[] AS focus",
    )
    .bind(body.id)
    .bind(name)
    .bind(clinic_bay)
    .bind(body.year)
    .bind(Jsonb(&body.passes))
    .bind(&body.focus)
    .fetch_one(&state.db)
    .await
    .map_err(|error| match error.as_database_error().and_then(|db| db.code()) {
        // unique_violation
        Some(code) if code == "23505" => (
            StatusCode::CONFLICT,
            format!("A student with ID {} already exists.", body.id),
        ),
        _ => (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()),
    })?;

    Ok((StatusCode::CREATED, Json(student)))
}

/// The fields a supervisor can change. The ID is fixed once created.
#[derive(Deserialize)]
pub struct StudentEdit {
    name: String,
    /// Bay number, 1 to 50.
    clinic_bay: i32,
    year: i16,
    /// Targets the student is focusing on.
    #[serde(default)]
    focus: Vec<String>,
}

pub async fn update(
    State(state): State<AppState>,
    Path(id): Path<i32>,
    Json(body): Json<StudentEdit>,
) -> Result<Json<Student>, ApiError> {
    let name = body.name.trim();
    let clinic_bay = body.clinic_bay;
    if !(1..=50).contains(&clinic_bay) {
        return Err((StatusCode::BAD_REQUEST, "Clinic bay must be between 1 and 50.".into()));
    }
    if name.is_empty() {
        return Err((StatusCode::BAD_REQUEST, "Name is required.".into()));
    }
    if !(1..=5).contains(&body.year) {
        return Err((StatusCode::BAD_REQUEST, "Year must be between 1 and 5.".into()));
    }
    if let Some(unknown) = body.focus.iter().find(|name| !targets::is_known(name)) {
        return Err((StatusCode::BAD_REQUEST, format!("Unknown clinical target: {unknown}")));
    }

    sqlx::query_as(
        "UPDATE students
         SET name = $2, clinic_bay = $3, year = $4, focus = $5::text[]::clinical_target[]
         WHERE id = $1
         RETURNING id, name, clinic_bay, year, passes, focus::text[] AS focus",
    )
    .bind(id)
    .bind(name)
    .bind(clinic_bay)
    .bind(body.year)
    .bind(&body.focus)
    .fetch_optional(&state.db)
    .await
    .map_err(|error| (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()))?
    .map(Json)
    .ok_or_else(|| not_found(id))
}

pub async fn delete(
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM students WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await
        .map_err(|error| match error.as_database_error().and_then(|db| db.code()) {
            // foreign_key_violation: the student still has appointments.
            Some(code) if code == "23503" => (
                StatusCode::CONFLICT,
                "This student has appointments and cannot be deleted.".into(),
            ),
            _ => (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()),
        })?;

    if result.rows_affected() == 0 {
        return Err(not_found(id));
    }
    Ok(StatusCode::NO_CONTENT)
}

fn not_found(id: i32) -> ApiError {
    (StatusCode::NOT_FOUND, format!("No student with ID {id}."))
}

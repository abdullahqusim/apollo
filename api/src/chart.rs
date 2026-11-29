//! A patient's dental chart: the condition of each tooth.
//!
//! Only teeth that are something other than sound have a row, so a new patient
//! starts with an empty chart. Teeth use FDI numbering: the first digit is the
//! quadrant (1 upper right, 2 upper left, 3 lower left, 4 lower right) and the
//! second counts out from the midline, 1 to 8.

use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::AppState;

type ApiError = (StatusCode, String);

/// A tooth with nothing recorded against it. It has no row.
const SOUND: &str = "sound";

/// What a tooth can be recorded as. Keep in step with `db/schema.sql`.
const CONDITIONS: [&str; 6] = ["decay", "filled", "crown", "root_treated", "to_extract", "missing"];

#[derive(Serialize, sqlx::FromRow)]
pub struct Tooth {
    tooth: i16,
    condition: String,
    note: String,
    updated_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct ToothEdit {
    /// One of the conditions, or `sound` to clear the tooth.
    condition: String,
    #[serde(default)]
    note: String,
}

fn is_tooth(tooth: i16) -> bool {
    (1..=4).contains(&(tooth / 10)) && (1..=8).contains(&(tooth % 10))
}

fn db_error(error: sqlx::Error) -> ApiError {
    match error.as_database_error().and_then(|db| db.code()) {
        // foreign_key_violation: no such patient.
        Some(code) if code == "23503" => (StatusCode::NOT_FOUND, "No patient with that ID.".into()),
        _ => (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()),
    }
}

/// `GET /patients/{id}/chart`: every tooth that is not sound.
pub async fn list(
    State(state): State<AppState>,
    Path(patient_id): Path<Uuid>,
) -> Result<Json<Vec<Tooth>>, ApiError> {
    let teeth = sqlx::query_as(
        "SELECT tooth, condition, note, updated_at FROM chart_teeth
         WHERE patient_id = $1 ORDER BY tooth",
    )
    .bind(patient_id)
    .fetch_all(&state.db)
    .await
    .map_err(db_error)?;
    Ok(Json(teeth))
}

/// `PUT /patients/{id}/chart/{tooth}`: records a tooth's condition, or clears
/// it with `sound`. Answers with the whole chart.
pub async fn set(
    State(state): State<AppState>,
    Path((patient_id, tooth)): Path<(Uuid, i16)>,
    Json(body): Json<ToothEdit>,
) -> Result<Json<Vec<Tooth>>, ApiError> {
    let bad = |message: &str| (StatusCode::BAD_REQUEST, message.to_string());
    if !is_tooth(tooth) {
        return Err(bad("No such tooth."));
    }
    let note = body.note.trim();
    if note.chars().count() > 500 {
        return Err(bad("A tooth's note can be at most 500 characters."));
    }

    if body.condition == SOUND {
        sqlx::query("DELETE FROM chart_teeth WHERE patient_id = $1 AND tooth = $2")
            .bind(patient_id)
            .bind(tooth)
            .execute(&state.db)
            .await
            .map_err(db_error)?;
    } else if CONDITIONS.contains(&body.condition.as_str()) {
        sqlx::query(
            "INSERT INTO chart_teeth (patient_id, tooth, condition, note) VALUES ($1, $2, $3, $4)
             ON CONFLICT (patient_id, tooth) DO UPDATE
                 SET condition = EXCLUDED.condition, note = EXCLUDED.note, updated_at = now()",
        )
        .bind(patient_id)
        .bind(tooth)
        .bind(&body.condition)
        .bind(note)
        .execute(&state.db)
        .await
        .map_err(db_error)?;
    } else {
        return Err(bad("Unknown tooth condition."));
    }

    list(State(state), Path(patient_id)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_the_thirty_two_teeth() {
        let teeth: Vec<i16> = (0..100).filter(|tooth| is_tooth(*tooth)).collect();
        assert_eq!(teeth.len(), 32);
        assert!(is_tooth(11) && is_tooth(18) && is_tooth(48));
        assert!(!is_tooth(19) && !is_tooth(10) && !is_tooth(51) && !is_tooth(-11));
    }
}

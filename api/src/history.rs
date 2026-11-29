//! A patient's clinical background: allergies, medical history and medications.
//!
//! Kept as three JSON lists on the patient, and read and written whole, because
//! the visit page edits them a row at a time and they are never queried into.

use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};
use serde::{Deserialize, Serialize};
use sqlx::types::Json as Jsonb;
use uuid::Uuid;

use crate::AppState;

type ApiError = (StatusCode, String);

const SEVERITIES: [&str; 3] = ["low", "moderate", "high"];

#[derive(Serialize, Deserialize, Clone)]
pub struct Allergy {
    substance: String,
    #[serde(default)]
    reaction: String,
    severity: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Condition {
    name: String,
    #[serde(default)]
    note: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Medication {
    name: String,
    #[serde(default)]
    dose: String,
}

#[derive(Serialize, Deserialize, sqlx::FromRow)]
pub struct History {
    allergies: Jsonb<Vec<Allergy>>,
    medical_history: Jsonb<Vec<Condition>>,
    medications: Jsonb<Vec<Medication>>,
}

fn not_found() -> ApiError {
    (StatusCode::NOT_FOUND, "No patient with that ID.".into())
}

fn internal(error: sqlx::Error) -> ApiError {
    (StatusCode::INTERNAL_SERVER_ERROR, error.to_string())
}

/// Trims every field and checks sizes. A row with no name is a mistake, not
/// something to store.
fn checked(mut history: History) -> Result<History, ApiError> {
    let bad = |message: &str| (StatusCode::BAD_REQUEST, message.to_string());
    let tidy = |text: &mut String| *text = text.trim().to_string();
    let fits = |text: &str| text.chars().count() <= 200;

    for allergy in history.allergies.iter_mut() {
        tidy(&mut allergy.substance);
        tidy(&mut allergy.reaction);
        if allergy.substance.is_empty() || !fits(&allergy.substance) || !fits(&allergy.reaction) {
            return Err(bad("Each allergy needs a substance, in up to 200 characters."));
        }
        if !SEVERITIES.contains(&allergy.severity.as_str()) {
            return Err(bad("An allergy's severity is low, moderate or high."));
        }
    }
    for condition in history.medical_history.iter_mut() {
        tidy(&mut condition.name);
        tidy(&mut condition.note);
        if condition.name.is_empty() || !fits(&condition.name) || !fits(&condition.note) {
            return Err(bad("Each condition needs a name, in up to 200 characters."));
        }
    }
    for medication in history.medications.iter_mut() {
        tidy(&mut medication.name);
        tidy(&mut medication.dose);
        if medication.name.is_empty() || !fits(&medication.name) || !fits(&medication.dose) {
            return Err(bad("Each medication needs a name, in up to 200 characters."));
        }
    }
    if history.allergies.len() > 50 || history.medical_history.len() > 50 || history.medications.len() > 50 {
        return Err(bad("Each list can hold up to 50 entries."));
    }
    Ok(history)
}

/// `GET /patients/{id}/history`
pub async fn get(
    State(state): State<AppState>,
    Path(patient_id): Path<Uuid>,
) -> Result<Json<History>, ApiError> {
    sqlx::query_as("SELECT allergies, medical_history, medications FROM patients WHERE id = $1")
        .bind(patient_id)
        .fetch_optional(&state.db)
        .await
        .map_err(internal)?
        .map(Json)
        .ok_or_else(not_found)
}

/// `PUT /patients/{id}/history`: replaces all three lists.
pub async fn set(
    State(state): State<AppState>,
    Path(patient_id): Path<Uuid>,
    Json(body): Json<History>,
) -> Result<Json<History>, ApiError> {
    let history = checked(body)?;
    sqlx::query_as(
        "UPDATE patients SET allergies = $2, medical_history = $3, medications = $4
         WHERE id = $1
         RETURNING allergies, medical_history, medications",
    )
    .bind(patient_id)
    .bind(&history.allergies)
    .bind(&history.medical_history)
    .bind(&history.medications)
    .fetch_optional(&state.db)
    .await
    .map_err(internal)?
    .map(Json)
    .ok_or_else(not_found)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn history(value: serde_json::Value) -> History {
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn trims_and_accepts_a_sensible_history() {
        let checked = checked(history(serde_json::json!({
            "allergies": [{ "substance": " Penicillin ", "reaction": "Rash", "severity": "low" }],
            "medical_history": [{ "name": "Asthma" }],
            "medications": [{ "name": "Salbutamol", "dose": "as needed" }]
        })))
        .unwrap();
        assert_eq!(checked.allergies[0].substance, "Penicillin");
        assert_eq!(checked.medical_history[0].note, "");
    }

    #[test]
    fn rejects_nameless_rows_and_unknown_severities() {
        for bad in [
            serde_json::json!({ "allergies": [{ "substance": " ", "severity": "low" }], "medical_history": [], "medications": [] }),
            serde_json::json!({ "allergies": [{ "substance": "Latex", "severity": "deadly" }], "medical_history": [], "medications": [] }),
            serde_json::json!({ "allergies": [], "medical_history": [{ "name": "" }], "medications": [] }),
        ] {
            assert!(checked(history(bad)).is_err());
        }
    }
}

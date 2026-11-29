//! X-ray images attached to a patient.
//!
//! The image is kept in the database with the rest of the record, so nothing
//! leaves this machine. Synthetic or openly licensed sample images only: never
//! upload a real patient's radiograph.
//!
//! A panoramic X-ray can be run through a small detection model, also on this
//! machine, which marks areas to look at. What it marks is a prompt for the
//! student and supervisor, never a diagnosis.

use std::{path::Path as FilePath, process::Stdio, time::Duration};

use anyhow::Context;
use axum::{
    Json,
    body::Bytes,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode, header},
    response::IntoResponse,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::types::Json as Stored;
use tokio::{io::AsyncWriteExt, process::Command};
use uuid::Uuid;

use crate::AppState;

type ApiError = (StatusCode, String);

/// The largest image accepted, in bytes. The route's body limit matches it.
pub const MAX_BYTES: usize = 12 * 1024 * 1024;

/// Keep in step with `db/schema.sql`.
const KINDS: [&str; 5] = ["bitewing", "periapical", "panoramic", "occlusal", "other"];

#[derive(Serialize, sqlx::FromRow)]
pub struct Xray {
    id: Uuid,
    patient_id: Uuid,
    /// The visit it was added in, if that appointment still exists.
    appointment_id: Option<Uuid>,
    kind: String,
    note: String,
    /// What the detector marked: `None` until it has been run, and an empty
    /// list when it found nothing.
    findings: Option<Stored<Vec<Finding>>>,
    created_at: DateTime<Utc>,
}

/// One area the detector marked. The box is in fractions of the image's width
/// and height, measured from the top-left corner.
#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Finding {
    /// `caries`, `periapical_lesion` or `impacted_tooth`.
    label: String,
    /// 0 to 1.
    confidence: f32,
    x: f32,
    y: f32,
    w: f32,
    h: f32,
}

/// What `detector/detect.py` prints.
#[derive(Deserialize)]
struct Detected {
    findings: Vec<Finding>,
}

#[derive(Deserialize)]
pub struct Upload {
    kind: String,
    #[serde(default)]
    note: String,
    appointment_id: Option<Uuid>,
}

fn bad(message: &str) -> ApiError {
    (StatusCode::BAD_REQUEST, message.to_string())
}

fn internal(error: sqlx::Error) -> ApiError {
    (StatusCode::INTERNAL_SERVER_ERROR, error.to_string())
}

/// The image type, worked out from the file's first bytes and not from what the
/// browser claims, so only real PNG, JPEG or WebP data is ever stored and served.
fn image_type(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some("image/png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

/// `GET /patients/{id}/xrays`: newest first, without the image data.
pub async fn list(
    State(state): State<AppState>,
    Path(patient_id): Path<Uuid>,
) -> Result<Json<Vec<Xray>>, ApiError> {
    let xrays = sqlx::query_as(
        "SELECT id, patient_id, appointment_id, kind, note, findings, created_at FROM xrays
         WHERE patient_id = $1 ORDER BY created_at DESC",
    )
    .bind(patient_id)
    .fetch_all(&state.db)
    .await
    .map_err(internal)?;
    Ok(Json(xrays))
}

/// `POST /patients/{id}/xrays?kind=...&note=...&appointment_id=...`: the request
/// body is the image file itself.
pub async fn upload(
    State(state): State<AppState>,
    Path(patient_id): Path<Uuid>,
    Query(upload): Query<Upload>,
    body: Bytes,
) -> Result<(StatusCode, Json<Xray>), ApiError> {
    if !KINDS.contains(&upload.kind.as_str()) {
        return Err(bad("Unknown kind of X-ray."));
    }
    let note = upload.note.trim();
    if note.chars().count() > 200 {
        return Err(bad("The note can be at most 200 characters."));
    }
    let content_type =
        image_type(&body).ok_or_else(|| bad("The file must be a PNG, JPEG or WebP image."))?;

    let xray = sqlx::query_as(
        "INSERT INTO xrays (patient_id, appointment_id, kind, note, content_type, image)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, patient_id, appointment_id, kind, note, findings, created_at",
    )
    .bind(patient_id)
    .bind(upload.appointment_id)
    .bind(&upload.kind)
    .bind(note)
    .bind(content_type)
    .bind(body.as_ref())
    .fetch_one(&state.db)
    .await
    .map_err(|error| match error.as_database_error().and_then(|db| db.code()) {
        // foreign_key_violation: no such patient or appointment.
        Some(code) if code == "23503" => {
            (StatusCode::NOT_FOUND, "No patient or appointment with that ID.".to_string())
        }
        _ => internal(error),
    })?;
    Ok((StatusCode::CREATED, Json(xray)))
}

/// `GET /xrays/{id}/image`: the image itself.
pub async fn image(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, ApiError> {
    let row: Option<(String, Vec<u8>)> =
        sqlx::query_as("SELECT content_type, image FROM xrays WHERE id = $1")
            .bind(id)
            .fetch_optional(&state.db)
            .await
            .map_err(internal)?;
    let (content_type, bytes) =
        row.ok_or_else(|| (StatusCode::NOT_FOUND, "No X-ray with that ID.".to_string()))?;

    let mut headers = HeaderMap::new();
    headers.insert(header::CONTENT_TYPE, content_type.parse().expect("a stored image type"));
    // An X-ray never changes once stored. `private` keeps it out of shared caches.
    headers.insert(header::CACHE_CONTROL, "private, max-age=3600".parse().expect("a header value"));
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, "nosniff".parse().expect("a header value"));
    Ok((headers, bytes))
}

/// `POST /xrays/{id}/analyse`: runs the detector on the image and stores what
/// it marked, replacing anything stored before.
pub async fn analyse(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Xray>, ApiError> {
    let row: Option<(String, Vec<u8>)> =
        sqlx::query_as("SELECT kind, image FROM xrays WHERE id = $1")
            .bind(id)
            .fetch_optional(&state.db)
            .await
            .map_err(internal)?;
    let (kind, image) =
        row.ok_or_else(|| (StatusCode::NOT_FOUND, "No X-ray with that ID.".to_string()))?;
    // The model was trained on panoramic films only and marks nonsense on the rest.
    if kind != "panoramic" {
        return Err(bad("The detector only reads panoramic X-rays."));
    }

    let findings = detect(&state.config.detector_dir, &image).await.map_err(|error| {
        tracing::error!("X-ray detector failed: {error:#}");
        (
            StatusCode::BAD_GATEWAY,
            "The X-ray detector could not be run. Check it is set up (detector/README.md).".to_string(),
        )
    })?;

    let xray = sqlx::query_as(
        "UPDATE xrays SET findings = $1 WHERE id = $2
         RETURNING id, patient_id, appointment_id, kind, note, findings, created_at",
    )
    .bind(Stored(&findings))
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal)?
    .ok_or_else(|| (StatusCode::NOT_FOUND, "No X-ray with that ID.".to_string()))?;
    Ok(Json(xray))
}

/// Runs `detect.py` with the image on its standard input and reads the findings
/// it prints. The model is small, so starting it for each image takes well under
/// a second and there is no extra server to keep running.
async fn detect(dir: &FilePath, image: &[u8]) -> anyhow::Result<Vec<Finding>> {
    let python = dir.join(".venv/bin/python");
    let mut child = Command::new(&python)
        .arg("-I")
        .arg(dir.join("detect.py"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .with_context(|| format!("could not start {}", python.display()))?;

    let mut stdin = child.stdin.take().context("the detector has no standard input")?;
    // If the script died early this fails with a broken pipe; its own error, read
    // below, says more, so that is reported first.
    let sent = stdin.write_all(image).await;
    drop(stdin);

    let output = tokio::time::timeout(Duration::from_secs(30), child.wait_with_output())
        .await
        .context("the detector took longer than 30 seconds")??;
    if !output.status.success() {
        anyhow::bail!("{}: {}", output.status, String::from_utf8_lossy(&output.stderr).trim());
    }
    sent.context("could not send the image to the detector")?;
    parse_findings(&output.stdout)
}

fn parse_findings(printed: &[u8]) -> anyhow::Result<Vec<Finding>> {
    let detected: Detected =
        serde_json::from_slice(printed).context("the detector printed something unexpected")?;
    Ok(detected.findings)
}

/// `DELETE /xrays/{id}`
pub async fn delete(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM xrays WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await
        .map_err(internal)?;
    if result.rows_affected() == 0 {
        return Err((StatusCode::NOT_FOUND, "No X-ray with that ID.".into()));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognises_images_by_their_first_bytes() {
        assert_eq!(image_type(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0]), Some("image/png"));
        assert_eq!(image_type(&[0xFF, 0xD8, 0xFF, 0xE0, 0, 0]), Some("image/jpeg"));
        assert_eq!(image_type(b"RIFF\x10\x00\x00\x00WEBPVP8 "), Some("image/webp"));
    }

    #[test]
    fn reads_what_the_detector_prints() {
        let printed = br#"{"findings": [{"label": "caries", "confidence": 0.76, "x": 0.65, "y": 0.52, "w": 0.08, "h": 0.22}]}"#;
        let findings = parse_findings(printed).expect("valid output");
        assert_eq!(
            findings,
            vec![Finding { label: "caries".into(), confidence: 0.76, x: 0.65, y: 0.52, w: 0.08, h: 0.22 }]
        );
        assert!(parse_findings(br#"{"findings": []}"#).expect("valid output").is_empty());
        assert!(parse_findings(b"Traceback (most recent call last):").is_err());
    }

    #[test]
    fn refuses_anything_that_is_not_an_image() {
        for bytes in [&b""[..], b"<svg onload=alert(1)>", b"<!doctype html>", b"RIFF\x10\x00\x00\x00WAVE"] {
            assert_eq!(image_type(bytes), None);
        }
    }
}

use serde::Serialize;
use uuid::Uuid;

/// One message on the dashboard's SSE stream. The `type` tag is also the SSE event name.
#[derive(Clone, Debug, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum AppEvent {
    /// Call panel: something happened on the phone line (webhook, fake transcript, hang-up).
    Call { call_id: Uuid, kind: String, detail: String },
    /// Triage panel, dimmed pane: a chunk of the model's reasoning trace.
    TriageThinking { call_id: Uuid, delta: String },
    /// Triage panel: one completed `key: value` line of the record.
    TriageField { call_id: Uuid, key: String, value: String },
    TriageDone { call_id: Uuid },
    TriageError { call_id: Uuid, message: String },
    /// A message was added to a patient's thread.
    Message { patient_id: Uuid },
}

impl AppEvent {
    pub fn name(&self) -> &'static str {
        match self {
            AppEvent::Call { .. } => "call",
            AppEvent::TriageThinking { .. } => "triage_thinking",
            AppEvent::TriageField { .. } => "triage_field",
            AppEvent::TriageDone { .. } => "triage_done",
            AppEvent::TriageError { .. } => "triage_error",
            AppEvent::Message { .. } => "message",
        }
    }
}

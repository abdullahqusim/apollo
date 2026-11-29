use std::{env, path::PathBuf};

use crate::sms::SmsConfig;

pub struct Config {
    pub database_url: String,
    pub bind_addr: String,
    pub web_origin: String,
    /// Where the web app is reachable from a patient's phone (its tunnel's
    /// address). The registration link in the text is built on it.
    pub public_web_url: String,
    pub ollama_url: String,
    pub triage_model: String,
    /// The folder holding the X-ray detector: `detect.py`, `model.onnx` and its `.venv`.
    pub detector_dir: PathBuf,
    /// Signing secret for the ElevenLabs post-call webhook. When unset, the
    /// webhook accepts unsigned requests, which is only acceptable for local testing.
    pub elevenlabs_webhook_secret: Option<String>,
    /// Twilio settings for the confirmation text. `None` when `SMS_ENABLED` is not true.
    pub sms: Option<SmsConfig>,
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        let var = |key: &str, default: &str| env::var(key).unwrap_or_else(|_| default.to_string());
        Ok(Self {
            database_url: env::var("DATABASE_URL")
                .map_err(|_| anyhow::anyhow!("DATABASE_URL is not set (copy .env.example to .env)"))?,
            bind_addr: var("BIND_ADDR", "127.0.0.1:8080"),
            web_origin: var("WEB_ORIGIN", "http://localhost:3000"),
            public_web_url: var("PUBLIC_WEB_URL", "http://localhost:3000").trim_end_matches('/').to_string(),
            ollama_url: var("OLLAMA_URL", "http://localhost:11434"),
            triage_model: var("TRIAGE_MODEL", "gpt-oss:20b"),
            detector_dir: var("DETECTOR_DIR", "../detector").into(),
            elevenlabs_webhook_secret: env::var("ELEVENLABS_WEBHOOK_SECRET")
                .ok()
                .filter(|secret| !secret.is_empty()),
            sms: SmsConfig::from_env()?,
        })
    }
}

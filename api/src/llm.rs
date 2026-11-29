//! Streaming client for the local model, over Ollama's `/api/chat` protocol.
//!
//! Ollama answers with newline-delimited JSON. Each line carries a small piece of
//! either `message.thinking` (the reasoning trace) or `message.content` (the answer).

use futures_util::StreamExt;
use serde::Deserialize;
use serde_json::{Value, json};

pub enum Chunk {
    Thinking(String),
    Content(String),
}

#[derive(Deserialize)]
struct ChatLine {
    #[serde(default)]
    message: Option<ChatMessage>,
    #[serde(default)]
    error: Option<String>,
}

#[derive(Deserialize)]
struct ChatMessage {
    #[serde(default)]
    thinking: String,
    #[serde(default)]
    content: String,
}

/// Runs one chat completion and calls `on_chunk` for every streamed piece.
pub async fn stream_chat(
    http: &reqwest::Client,
    base_url: &str,
    model: &str,
    system: &str,
    user: &str,
    // A JSON schema the answer must match (Ollama's structured outputs), or
    // `None` for plain text.
    format: Option<&Value>,
    // The most tokens to generate. The reasoning before the answer counts too.
    max_tokens: u32,
    mut on_chunk: impl FnMut(Chunk),
) -> anyhow::Result<()> {
    let mut body = json!({
        "model": model,
        "stream": true,
        // gpt-oss cannot turn thinking off; "low" is the fastest setting.
        "think": "low",
        // Keep the model in memory between calls so demos do not pay the load time.
        "keep_alive": "2h",
        "options": { "temperature": 0.2, "num_predict": max_tokens },
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": user },
        ],
    });
    if let Some(format) = format {
        body["format"] = format.clone();
    }

    let response = http
        .post(format!("{base_url}/api/chat"))
        .json(&body)
        .send()
        .await?;
    if !response.status().is_success() {
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        anyhow::bail!("model server returned {status}: {text}");
    }

    let mut bytes = response.bytes_stream();
    let mut buffer: Vec<u8> = Vec::new();
    while let Some(part) = bytes.next().await {
        buffer.extend_from_slice(&part?);
        while let Some(end) = buffer.iter().position(|b| *b == b'\n') {
            let line: Vec<u8> = buffer.drain(..=end).collect();
            let line = String::from_utf8_lossy(&line);
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            let parsed: ChatLine = serde_json::from_str(line)?;
            if let Some(error) = parsed.error {
                anyhow::bail!("model server error: {error}");
            }
            if let Some(message) = parsed.message {
                if !message.thinking.is_empty() {
                    on_chunk(Chunk::Thinking(message.thinking));
                }
                if !message.content.is_empty() {
                    on_chunk(Chunk::Content(message.content));
                }
            }
        }
    }
    Ok(())
}

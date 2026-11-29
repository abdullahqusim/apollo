mod allocation;
mod appointments;
mod booking;
mod calls;
mod chart;
mod config;
mod events;
mod history;
mod llm;
mod messages;
mod patients;
mod register;
mod routes;
mod sms;
mod students;
mod summary;
mod targets;
mod triage;
mod xrays;

use std::sync::Arc;

use sqlx::postgres::PgPoolOptions;
use tokio::sync::broadcast;
use tower_http::{cors::CorsLayer, trace::TraceLayer};

use crate::{config::Config, events::AppEvent};

#[derive(Clone)]
pub struct AppState {
    pub db: sqlx::PgPool,
    pub config: Arc<Config>,
    pub http: reqwest::Client,
    /// Everything the dashboard shows goes through this channel and out over SSE.
    pub events: broadcast::Sender<AppEvent>,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt::init();

    // `cargo run -- sms-test` sends one real text to TEST_SMS_TO and exits.
    if std::env::args().nth(1).as_deref() == Some("sms-test") {
        return sms::manual_check().await;
    }

    let config = Config::from_env()?;
    match &config.sms {
        Some(sms) => tracing::info!("confirmation SMS enabled, sender {:?}", sms.sender_id),
        None => tracing::info!("confirmation SMS disabled (SMS_ENABLED is not true)"),
    }

    let db = PgPoolOptions::new()
        .max_connections(5)
        .connect(&config.database_url)
        .await?;

    let (events, _) = broadcast::channel(1024);
    let cors = CorsLayer::new()
        .allow_origin(config.web_origin.parse::<axum::http::HeaderValue>()?)
        .allow_methods(tower_http::cors::Any)
        .allow_headers(tower_http::cors::Any);

    let bind_addr = config.bind_addr.clone();
    let state = AppState {
        db,
        config: Arc::new(config),
        http: reqwest::Client::new(),
        events,
    };

    let app = routes::router()
        .with_state(state)
        .layer(cors)
        .layer(TraceLayer::new_for_http());

    let listener = tokio::net::TcpListener::bind(&bind_addr).await?;
    tracing::info!("api listening on http://{bind_addr}");
    axum::serve(listener, app).await?;
    Ok(())
}

use axum::{
    extract::State,
    http::{header, StatusCode, Uri},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde_json::json;
use std::path::PathBuf;
use std::sync::Arc;

use crate::lua::{self, LuaModule};
use crate::providers::{self, ChatRequest};

#[derive(rust_embed::RustEmbed)]
#[folder = "web-dist"]
struct Assets;

#[derive(Clone)]
struct AppState {
    client: reqwest::Client,
    modules: Arc<Vec<LuaModule>>,
}

pub async fn serve(port: u16, open_browser: bool, providers_dir: Option<PathBuf>) -> anyhow::Result<()> {
    let modules = lua::load_modules(providers_dir.as_deref())?;
    if !modules.is_empty() {
        println!("Loaded {} Lua provider module(s):", modules.len());
        for module in &modules {
            println!("  {} ({})", module.name, module.path.display());
        }
    }

    let state = AppState {
        client: reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(600))
            .build()?,
        modules: Arc::new(modules),
    };

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/providers", get(list_providers))
        .route("/api/chat", post(chat))
        .fallback(static_handler)
        .with_state(state);

    let addr = format!("127.0.0.1:{port}");
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    let url = format!("http://{addr}");
    println!("Prompt2Prompt running at {url}");
    println!("Keys can come from the UI or from env vars (ANTHROPIC_API_KEY, OPENAI_API_KEY, ...).");

    if open_browser {
        let _ = open::that(&url);
    }

    axum::serve(listener, app).await?;
    Ok(())
}

async fn health() -> impl IntoResponse {
    Json(json!({
        "ok": true,
        "version": env!("CARGO_PKG_VERSION"),
        "mode": "local",
    }))
}

async fn list_providers(State(state): State<AppState>) -> impl IntoResponse {
    let custom: Vec<_> = state
        .modules
        .iter()
        .map(|m| json!({ "name": m.name, "models": m.models }))
        .collect();
    Json(json!({ "builtin": providers::BUILTIN_IDS, "custom": custom }))
}

async fn chat(State(state): State<AppState>, Json(req): Json<ChatRequest>) -> Response {
    // Lua modules take precedence so users can shadow a builtin if they want.
    if let Some(module) = state.modules.iter().find(|m| m.name == req.provider) {
        let path = module.path.clone();
        let result = tokio::task::spawn_blocking(move || lua::run_chat(&path, &req)).await;
        return match result {
            Ok(Ok(response)) => Json(response).into_response(),
            Ok(Err(err)) => error_response(&format!("{err:#}")),
            Err(err) => error_response(&format!("lua task panicked: {err}")),
        };
    }

    match providers::dispatch(&state.client, req).await {
        Ok(response) => Json(response).into_response(),
        Err(err) => error_response(&format!("{err:#}")),
    }
}

fn error_response(message: &str) -> Response {
    (
        StatusCode::BAD_GATEWAY,
        Json(json!({ "error": message })),
    )
        .into_response()
}

async fn static_handler(uri: Uri) -> Response {
    let path = uri.path().trim_start_matches('/');
    let path = if path.is_empty() { "index.html" } else { path };

    match Assets::get(path) {
        Some(file) => {
            let mime = mime_guess::from_path(path).first_or_octet_stream();
            ([(header::CONTENT_TYPE, mime.as_ref())], file.data).into_response()
        }
        None => match Assets::get("index.html") {
            Some(index) => (
                [(header::CONTENT_TYPE, "text/html")],
                index.data,
            )
                .into_response(),
            None => (StatusCode::NOT_FOUND, "not found").into_response(),
        },
    }
}

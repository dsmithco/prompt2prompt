use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const BUILTIN_IDS: &[&str] = &[
    "anthropic",
    "openai",
    "google",
    "openrouter",
    "groq",
    "mistral",
    "deepseek",
    "xai",
    "custom",
];

#[derive(Debug, Deserialize, Clone)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
pub struct ChatRequest {
    pub provider: String,
    pub model: String,
    #[serde(default)]
    pub base_url: Option<String>,
    #[serde(default)]
    pub api_key: Option<String>,
    #[serde(default)]
    pub system: String,
    pub messages: Vec<ChatMessage>,
    #[serde(default = "default_max_tokens")]
    pub max_tokens: u32,
    #[serde(default)]
    pub temperature: Option<f64>,
}

fn default_max_tokens() -> u32 {
    1024
}

#[derive(Debug, Serialize)]
pub struct ChatResponse {
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub input_tokens: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output_tokens: Option<u64>,
}

fn key_for(req: &ChatRequest, env_var: &str) -> Result<String> {
    if let Some(k) = req.api_key.as_deref() {
        if !k.is_empty() {
            return Ok(k.to_string());
        }
    }
    std::env::var(env_var)
        .map_err(|_| anyhow!("No API key provided and {env_var} is not set"))
}

/// Models that reject sampling parameters entirely.
fn allows_temperature(model: &str) -> bool {
    const NO_TEMP_PREFIXES: &[&str] = &[
        "claude-fable-5",
        "claude-opus-4-7",
        "claude-opus-4-8",
        "claude-sonnet-5",
        "gpt-5",
        "o1",
        "o3",
        "o4",
    ];
    !NO_TEMP_PREFIXES.iter().any(|p| model.starts_with(p))
}

pub async fn dispatch(client: &reqwest::Client, req: ChatRequest) -> Result<ChatResponse> {
    match req.provider.as_str() {
        "anthropic" => call_anthropic(client, &req).await,
        "google" => call_google(client, &req).await,
        "openai" => {
            let key = key_for(&req, "OPENAI_API_KEY")?;
            call_openai_compatible(client, &req, "https://api.openai.com/v1", &key, true).await
        }
        "openrouter" => {
            let key = key_for(&req, "OPENROUTER_API_KEY")?;
            call_openai_compatible(client, &req, "https://openrouter.ai/api/v1", &key, false).await
        }
        "groq" => {
            let key = key_for(&req, "GROQ_API_KEY")?;
            call_openai_compatible(client, &req, "https://api.groq.com/openai/v1", &key, false)
                .await
        }
        "mistral" => {
            let key = key_for(&req, "MISTRAL_API_KEY")?;
            call_openai_compatible(client, &req, "https://api.mistral.ai/v1", &key, false).await
        }
        "deepseek" => {
            let key = key_for(&req, "DEEPSEEK_API_KEY")?;
            call_openai_compatible(client, &req, "https://api.deepseek.com/v1", &key, false).await
        }
        "xai" => {
            let key = key_for(&req, "XAI_API_KEY")?;
            call_openai_compatible(client, &req, "https://api.x.ai/v1", &key, false).await
        }
        "custom" => {
            let base = req
                .base_url
                .clone()
                .filter(|b| !b.is_empty())
                .context("custom provider requires base_url")?;
            let key = req.api_key.clone().unwrap_or_default();
            call_openai_compatible(client, &req, base.trim_end_matches('/'), &key, false).await
        }
        other => bail!("Unknown provider: {other}"),
    }
}

async fn post_json(
    client: &reqwest::Client,
    url: &str,
    headers: &[(&str, String)],
    body: Value,
) -> Result<Value> {
    let mut builder = client.post(url).json(&body);
    for (name, value) in headers {
        builder = builder.header(*name, value);
    }
    let res = builder.send().await.context("request failed")?;
    let status = res.status();
    let text = res.text().await.unwrap_or_default();
    if !status.is_success() {
        bail!("HTTP {status}: {}", text.chars().take(400).collect::<String>());
    }
    serde_json::from_str(&text).context("provider returned non-JSON response")
}

async fn call_anthropic(client: &reqwest::Client, req: &ChatRequest) -> Result<ChatResponse> {
    let key = key_for(req, "ANTHROPIC_API_KEY")?;
    let mut body = json!({
        "model": req.model,
        "max_tokens": req.max_tokens,
        "system": req.system,
        "messages": req.messages.iter().map(|m| json!({"role": m.role, "content": m.content})).collect::<Vec<_>>(),
    });
    if let Some(t) = req.temperature {
        if allows_temperature(&req.model) {
            body["temperature"] = json!(t);
        }
    }
    let data = post_json(
        client,
        "https://api.anthropic.com/v1/messages",
        &[
            ("x-api-key", key),
            ("anthropic-version", "2023-06-01".into()),
        ],
        body,
    )
    .await?;

    let text = data["content"]
        .as_array()
        .map(|blocks| {
            blocks
                .iter()
                .filter(|b| b["type"] == "text")
                .filter_map(|b| b["text"].as_str())
                .collect::<String>()
        })
        .unwrap_or_default();
    Ok(ChatResponse {
        text,
        input_tokens: data["usage"]["input_tokens"].as_u64(),
        output_tokens: data["usage"]["output_tokens"].as_u64(),
    })
}

async fn call_openai_compatible(
    client: &reqwest::Client,
    req: &ChatRequest,
    base_url: &str,
    key: &str,
    is_openai: bool,
) -> Result<ChatResponse> {
    let mut messages = vec![json!({"role": "system", "content": req.system})];
    messages.extend(
        req.messages
            .iter()
            .map(|m| json!({"role": m.role, "content": m.content})),
    );
    let mut body = json!({ "model": req.model, "messages": messages });
    if is_openai {
        body["max_completion_tokens"] = json!(req.max_tokens);
    } else {
        body["max_tokens"] = json!(req.max_tokens);
    }
    if let Some(t) = req.temperature {
        if allows_temperature(&req.model) {
            body["temperature"] = json!(t);
        }
    }
    let data = post_json(
        client,
        &format!("{base_url}/chat/completions"),
        &[("Authorization", format!("Bearer {key}"))],
        body,
    )
    .await?;

    let text = data["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or_default()
        .to_string();
    Ok(ChatResponse {
        text,
        input_tokens: data["usage"]["prompt_tokens"].as_u64(),
        output_tokens: data["usage"]["completion_tokens"].as_u64(),
    })
}

async fn call_google(client: &reqwest::Client, req: &ChatRequest) -> Result<ChatResponse> {
    let key = key_for(req, "GEMINI_API_KEY")
        .or_else(|_| key_for(req, "GOOGLE_API_KEY"))?;
    let contents: Vec<Value> = req
        .messages
        .iter()
        .map(|m| {
            json!({
                "role": if m.role == "assistant" { "model" } else { "user" },
                "parts": [{"text": m.content}],
            })
        })
        .collect();
    let body = json!({
        "systemInstruction": {"parts": [{"text": req.system}]},
        "contents": contents,
        "generationConfig": {
            "temperature": req.temperature.unwrap_or(1.0),
            "maxOutputTokens": req.max_tokens,
        },
    });
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent",
        req.model
    );
    let data = post_json(client, &url, &[("x-goog-api-key", key)], body).await?;

    let text = data["candidates"][0]["content"]["parts"]
        .as_array()
        .map(|parts| {
            parts
                .iter()
                .filter_map(|p| p["text"].as_str())
                .collect::<String>()
        })
        .unwrap_or_default();
    Ok(ChatResponse {
        text,
        input_tokens: data["usageMetadata"]["promptTokenCount"].as_u64(),
        output_tokens: data["usageMetadata"]["candidatesTokenCount"].as_u64(),
    })
}

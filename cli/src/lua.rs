use anyhow::{anyhow, bail, Context, Result};
use mlua::{Lua, LuaSerdeExt, Table, Value as LuaValue};
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::providers::{ChatRequest, ChatResponse};

/// A custom provider defined by a Lua file. See examples/providers/ for the API.
///
/// A module file must return a table:
///   return {
///     name = "my-endpoint",            -- optional, defaults to the file name
///     models = {                        -- optional, advertised to the UI
///       { id = "my-model", input_per_mtok = 0.5, output_per_mtok = 1.5 },
///     },
///     build_request = function(ctx) ... end,   -- required
///     parse_response = function(status, body) ... end, -- required
///   }
#[derive(Debug, Clone)]
pub struct LuaModule {
    pub name: String,
    pub path: PathBuf,
    pub models: Vec<LuaModel>,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct LuaModel {
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub input_per_mtok: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output_per_mtok: Option<f64>,
}

pub fn default_providers_dir() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("prompt2prompt")
        .join("providers")
}

fn candidate_dirs(extra: Option<&Path>) -> Vec<PathBuf> {
    let mut dirs = vec![default_providers_dir(), PathBuf::from("providers")];
    if let Some(dir) = extra {
        dirs.push(dir.to_path_buf());
    }
    dirs
}

pub fn load_modules(extra_dir: Option<&Path>) -> Result<Vec<LuaModule>> {
    let mut modules = Vec::new();
    for dir in candidate_dirs(extra_dir) {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("lua") {
                continue;
            }
            match load_module_meta(&path) {
                Ok(module) => modules.push(module),
                Err(err) => eprintln!("warning: skipping {}: {err:#}", path.display()),
            }
        }
    }
    Ok(modules)
}

fn setup_lua(lua: &Lua) -> Result<()> {
    let globals = lua.globals();
    globals.set(
        "getenv",
        lua.create_function(|_, name: String| Ok(std::env::var(name).ok()))?,
    )?;
    globals.set(
        "json_encode",
        lua.create_function(|lua, value: LuaValue| {
            let json: serde_json::Value = lua.from_value(value)?;
            serde_json::to_string(&json).map_err(mlua::Error::external)
        })?,
    )?;
    globals.set(
        "json_decode",
        lua.create_function(|lua, text: String| {
            let json: serde_json::Value =
                serde_json::from_str(&text).map_err(mlua::Error::external)?;
            lua.to_value(&json)
        })?,
    )?;
    Ok(())
}

fn eval_module(lua: &Lua, path: &Path) -> Result<Table> {
    let code = std::fs::read_to_string(path)
        .with_context(|| format!("reading {}", path.display()))?;
    lua.load(&code)
        .set_name(path.to_string_lossy())
        .eval::<Table>()
        .with_context(|| format!("evaluating {}", path.display()))
}

fn load_module_meta(path: &Path) -> Result<LuaModule> {
    let lua = Lua::new();
    setup_lua(&lua)?;
    let table = eval_module(&lua, path)?;

    let name: String = table.get::<Option<String>>("name")?.unwrap_or_else(|| {
        path.file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_else(|| "unnamed".into())
    });

    if !table.contains_key("build_request")? || !table.contains_key("parse_response")? {
        bail!("module must define build_request(ctx) and parse_response(status, body)");
    }

    let mut models = Vec::new();
    if let Some(list) = table.get::<Option<Table>>("models")? {
        for entry in list.sequence_values::<Table>() {
            let entry = entry?;
            models.push(LuaModel {
                id: entry.get("id")?,
                input_per_mtok: entry.get("input_per_mtok")?,
                output_per_mtok: entry.get("output_per_mtok")?,
            });
        }
    }

    Ok(LuaModule {
        name,
        path: path.to_path_buf(),
        models,
    })
}

/// Execute one chat call through a Lua module. Runs synchronously; call from
/// spawn_blocking. The module file is re-read on every call so edits take
/// effect without restarting the server.
pub fn run_chat(module_path: &Path, req: &ChatRequest) -> Result<ChatResponse> {
    let lua = Lua::new();
    setup_lua(&lua)?;
    let table = eval_module(&lua, module_path)?;

    // Build the ctx table handed to build_request.
    let ctx = lua.create_table()?;
    ctx.set("model", req.model.clone())?;
    ctx.set("system", req.system.clone())?;
    ctx.set("max_tokens", req.max_tokens)?;
    ctx.set("temperature", req.temperature)?;
    ctx.set("api_key", req.api_key.clone())?;
    ctx.set("base_url", req.base_url.clone())?;
    let messages = lua.create_table()?;
    for (i, m) in req.messages.iter().enumerate() {
        let msg = lua.create_table()?;
        msg.set("role", m.role.clone())?;
        msg.set("content", m.content.clone())?;
        messages.set(i + 1, msg)?;
    }
    ctx.set("messages", messages)?;

    let build_request: mlua::Function = table.get("build_request")?;
    let request_spec: Table = build_request
        .call(ctx)
        .map_err(|e| anyhow!("build_request failed: {e}"))?;

    let url: String = request_spec
        .get::<Option<String>>("url")?
        .context("build_request must return a table with a url")?;
    let method: String = request_spec
        .get::<Option<String>>("method")?
        .unwrap_or_else(|| "POST".into());
    let body: Option<String> = request_spec.get("body")?;

    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(600))
        .build()?;
    let mut builder = match method.to_uppercase().as_str() {
        "GET" => client.get(&url),
        "PUT" => client.put(&url),
        _ => client.post(&url),
    };
    if let Some(headers) = request_spec.get::<Option<Table>>("headers")? {
        for pair in headers.pairs::<String, String>() {
            let (name, value) = pair?;
            builder = builder.header(name, value);
        }
    }
    if let Some(body) = body {
        builder = builder.body(body);
    }

    let response = builder.send().context("request to custom endpoint failed")?;
    let status = response.status().as_u16();
    let body_text = response.text().unwrap_or_default();

    let parse_response: mlua::Function = table.get("parse_response")?;
    let parsed: Table = parse_response
        .call((status, body_text))
        .map_err(|e| anyhow!("parse_response failed: {e}"))?;

    if let Some(error) = parsed.get::<Option<String>>("error")? {
        bail!("{error}");
    }

    Ok(ChatResponse {
        text: parsed.get::<Option<String>>("text")?.unwrap_or_default(),
        input_tokens: parsed.get::<Option<u64>>("input_tokens")?,
        output_tokens: parsed.get::<Option<u64>>("output_tokens")?,
    })
}

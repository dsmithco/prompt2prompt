import type {
  ChatMessage,
  ChatResult,
  EndpointConfig,
  LocalBackendInfo,
  ProviderDef,
  Usage,
} from "./types";

/**
 * Default pricing is a snapshot (July 2026) and will drift. Every price is
 * editable in the UI and persisted, so treat these as starting points.
 */
export const BUILTIN_PROVIDERS: ProviderDef[] = [
  {
    id: "anthropic",
    label: "Anthropic",
    kind: "anthropic",
    baseUrl: "https://api.anthropic.com",
    keyName: "x-api-key",
    docsUrl: "https://platform.claude.com/docs",
    models: [
      { id: "claude-fable-5", inputPerMTok: 10, outputPerMTok: 50 },
      { id: "claude-opus-4-8", inputPerMTok: 5, outputPerMTok: 25 },
      { id: "claude-opus-4-7", inputPerMTok: 5, outputPerMTok: 25 },
      { id: "claude-sonnet-5", inputPerMTok: 3, outputPerMTok: 15 },
      { id: "claude-sonnet-4-6", inputPerMTok: 3, outputPerMTok: 15 },
      { id: "claude-haiku-4-5", inputPerMTok: 1, outputPerMTok: 5 },
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    kind: "openai",
    baseUrl: "https://api.openai.com/v1",
    keyName: "Authorization",
    docsUrl: "https://developers.openai.com/api",
    models: [
      { id: "gpt-5.6-sol", inputPerMTok: 5, outputPerMTok: 30 },
      { id: "gpt-5.6-terra", inputPerMTok: 2.5, outputPerMTok: 15 },
      { id: "gpt-5.6-luna", inputPerMTok: 1, outputPerMTok: 6 },
      { id: "gpt-5.5", inputPerMTok: 5, outputPerMTok: 30 },
      { id: "gpt-5.4", inputPerMTok: 2.5, outputPerMTok: 15 },
      { id: "gpt-5.4-mini", inputPerMTok: 0.75, outputPerMTok: 4.5 },
      { id: "gpt-5.4-nano", inputPerMTok: 0.2, outputPerMTok: 1.25 },
    ],
  },
  {
    id: "google",
    label: "Google Gemini",
    kind: "google",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    keyName: "x-goog-api-key",
    docsUrl: "https://ai.google.dev",
    models: [
      { id: "gemini-3.5-flash", inputPerMTok: 1.5, outputPerMTok: 9 },
      { id: "gemini-3.1-pro", inputPerMTok: 2, outputPerMTok: 12 },
      { id: "gemini-3-flash-preview", inputPerMTok: 0.5, outputPerMTok: 3 },
      { id: "gemini-2.5-flash", inputPerMTok: 0.3, outputPerMTok: 2.5 },
      { id: "gemini-2.5-flash-lite", inputPerMTok: 0.1, outputPerMTok: 0.4 },
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    kind: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    keyName: "Authorization",
    docsUrl: "https://openrouter.ai/docs",
    models: [
      { id: "meta-llama/llama-4-maverick", inputPerMTok: 0.2, outputPerMTok: 0.85 },
      { id: "qwen/qwen3-235b-a22b", inputPerMTok: 0.2, outputPerMTok: 0.6 },
      { id: "deepseek/deepseek-chat-v3.2", inputPerMTok: 0.28, outputPerMTok: 0.42 },
    ],
  },
  {
    id: "groq",
    label: "Groq",
    kind: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    keyName: "Authorization",
    docsUrl: "https://console.groq.com/docs",
    models: [
      { id: "llama-3.3-70b-versatile", inputPerMTok: 0.59, outputPerMTok: 0.79 },
      { id: "llama-3.1-8b-instant", inputPerMTok: 0.05, outputPerMTok: 0.08 },
    ],
  },
  {
    id: "mistral",
    label: "Mistral",
    kind: "openai-compatible",
    baseUrl: "https://api.mistral.ai/v1",
    keyName: "Authorization",
    docsUrl: "https://docs.mistral.ai",
    models: [
      { id: "mistral-large-latest", inputPerMTok: 2, outputPerMTok: 6 },
      { id: "mistral-small-latest", inputPerMTok: 0.1, outputPerMTok: 0.3 },
    ],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    kind: "openai-compatible",
    baseUrl: "https://api.deepseek.com/v1",
    keyName: "Authorization",
    docsUrl: "https://api-docs.deepseek.com",
    models: [
      { id: "deepseek-chat", inputPerMTok: 0.28, outputPerMTok: 0.42 },
      { id: "deepseek-reasoner", inputPerMTok: 0.28, outputPerMTok: 0.42 },
    ],
  },
  {
    id: "xai",
    label: "xAI",
    kind: "openai-compatible",
    baseUrl: "https://api.x.ai/v1",
    keyName: "Authorization",
    docsUrl: "https://docs.x.ai",
    models: [
      { id: "grok-4", inputPerMTok: 3, outputPerMTok: 15 },
      { id: "grok-4-fast", inputPerMTok: 0.2, outputPerMTok: 0.5 },
    ],
  },
  {
    id: "custom",
    label: "Custom (OpenAI-compatible)",
    kind: "openai-compatible",
    baseUrl: "",
    keyName: "Authorization",
    models: [],
  },
];

/** Rough estimate used only when the API omits usage data. */
export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

// ---------------------------------------------------------------------------
// Local backend (Rust binary) detection
// ---------------------------------------------------------------------------

let localBackend: LocalBackendInfo = { active: false, customProviders: [] };

export function getLocalBackend(): LocalBackendInfo {
  return localBackend;
}

export async function detectLocalBackend(): Promise<LocalBackendInfo> {
  try {
    const res = await fetch("/api/health", { signal: AbortSignal.timeout(1500) });
    if (!res.ok) throw new Error("no backend");
    const health = (await res.json()) as { ok: boolean; version?: string };
    if (!health.ok) throw new Error("no backend");

    let customProviders: ProviderDef[] = [];
    try {
      const provRes = await fetch("/api/providers");
      if (provRes.ok) {
        const data = (await provRes.json()) as {
          custom: { name: string; models: { id: string; input_per_mtok?: number; output_per_mtok?: number }[] }[];
        };
        customProviders = data.custom.map((p) => ({
          id: `lua:${p.name}`,
          label: `${p.name} (Lua)`,
          kind: "lua" as const,
          baseUrl: "",
          keyName: "Authorization",
          keyOptional: true,
          models: p.models.map((m) => ({
            id: m.id,
            inputPerMTok: m.input_per_mtok ?? 0,
            outputPerMTok: m.output_per_mtok ?? 0,
          })),
        }));
      }
    } catch {
      // providers listing is optional
    }
    localBackend = { active: true, version: health.version, customProviders };
  } catch {
    localBackend = { active: false, customProviders: [] };
  }
  return localBackend;
}

// ---------------------------------------------------------------------------
// Chat calls
// ---------------------------------------------------------------------------

export interface ChatParams {
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
  temperature: number;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
  }
}

function providerDef(cfg: EndpointConfig, extra: ProviderDef[]): ProviderDef {
  const all = [...BUILTIN_PROVIDERS, ...extra];
  const def = all.find((p) => p.id === cfg.providerId);
  if (!def) throw new ProviderError(`Unknown provider: ${cfg.providerId}`);
  return def;
}

/** Models that reject sampling parameters entirely. */
const NO_TEMPERATURE = [/^claude-fable-5/, /^claude-opus-4-[78]/, /^claude-sonnet-5/, /^gpt-5/, /^o\d/];

function allowsTemperature(model: string): boolean {
  return !NO_TEMPERATURE.some((re) => re.test(model));
}

export async function callChat(
  cfg: EndpointConfig,
  params: ChatParams,
  signal: AbortSignal,
): Promise<ChatResult> {
  const def = providerDef(cfg, localBackend.customProviders);
  if (localBackend.active) {
    return callViaLocalBackend(cfg, def, params, signal);
  }
  switch (def.kind) {
    case "anthropic":
      return callAnthropic(cfg, def, params, signal);
    case "google":
      return callGoogle(cfg, def, params, signal);
    case "openai":
    case "openai-compatible":
      return callOpenAICompatible(cfg, def, params, signal);
    case "lua":
      throw new ProviderError("Lua providers require the local binary (prompt2prompt serve).");
  }
}

async function parseJsonOrThrow(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!res.ok) {
    throw new ProviderError(`HTTP ${res.status}: ${text.slice(0, 400)}`, res.status);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError(`Provider returned non-JSON response: ${text.slice(0, 200)}`);
  }
}

function usageOrEstimate(
  input: number | undefined,
  output: number | undefined,
  params: ChatParams,
  outputText: string,
): Usage {
  if (typeof input === "number" && typeof output === "number") {
    return { inputTokens: input, outputTokens: output, estimated: false };
  }
  const inputText = params.system + params.messages.map((m) => m.content).join("");
  return {
    inputTokens: estimateTokens(inputText),
    outputTokens: estimateTokens(outputText),
    estimated: true,
  };
}

async function callViaLocalBackend(
  cfg: EndpointConfig,
  def: ProviderDef,
  params: ChatParams,
  signal: AbortSignal,
): Promise<ChatResult> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify({
      provider: def.kind === "lua" ? def.id.replace(/^lua:/, "") : def.id,
      model: cfg.model,
      base_url: cfg.baseUrl || undefined,
      api_key: cfg.apiKey || undefined,
      system: params.system,
      messages: params.messages,
      max_tokens: params.maxTokens,
      temperature: allowsTemperature(cfg.model) ? params.temperature : undefined,
    }),
  });
  const data = (await parseJsonOrThrow(res)) as {
    text?: string;
    input_tokens?: number;
    output_tokens?: number;
    error?: string;
  };
  if (data.error) throw new ProviderError(data.error);
  const text = data.text ?? "";
  return { text, usage: usageOrEstimate(data.input_tokens, data.output_tokens, params, text) };
}

async function callAnthropic(
  cfg: EndpointConfig,
  def: ProviderDef,
  params: ChatParams,
  signal: AbortSignal,
): Promise<ChatResult> {
  const body: Record<string, unknown> = {
    model: cfg.model,
    max_tokens: params.maxTokens,
    system: params.system,
    messages: params.messages,
  };
  if (allowsTemperature(cfg.model)) body.temperature = params.temperature;

  const res = await fetch(`${def.baseUrl}/v1/messages`, {
    method: "POST",
    signal,
    headers: {
      "content-type": "application/json",
      "x-api-key": cfg.apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify(body),
  });
  const data = (await parseJsonOrThrow(res)) as {
    content: { type: string; text?: string }[];
    usage?: { input_tokens?: number; output_tokens?: number };
    stop_reason?: string;
  };
  const text = (data.content ?? [])
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("");
  if (data.stop_reason === "refusal" && !text) {
    throw new ProviderError("The model declined this request (stop_reason: refusal).");
  }
  return {
    text,
    usage: usageOrEstimate(data.usage?.input_tokens, data.usage?.output_tokens, params, text),
  };
}

async function callOpenAICompatible(
  cfg: EndpointConfig,
  def: ProviderDef,
  params: ChatParams,
  signal: AbortSignal,
): Promise<ChatResult> {
  const baseUrl = (cfg.providerId === "custom" ? cfg.baseUrl : def.baseUrl).replace(/\/$/, "");
  if (!baseUrl) throw new ProviderError("Custom provider requires a base URL.");

  const messages = [{ role: "system", content: params.system }, ...params.messages];
  const body: Record<string, unknown> = { model: cfg.model, messages };
  if (def.kind === "openai") {
    body.max_completion_tokens = params.maxTokens;
  } else {
    body.max_tokens = params.maxTokens;
  }
  if (allowsTemperature(cfg.model)) body.temperature = params.temperature;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    signal,
    headers: {
      "content-type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify(body),
  });
  const data = (await parseJsonOrThrow(res)) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = data.choices?.[0]?.message?.content ?? "";
  return {
    text,
    usage: usageOrEstimate(data.usage?.prompt_tokens, data.usage?.completion_tokens, params, text),
  };
}

async function callGoogle(
  cfg: EndpointConfig,
  def: ProviderDef,
  params: ChatParams,
  signal: AbortSignal,
): Promise<ChatResult> {
  const body = {
    systemInstruction: { parts: [{ text: params.system }] },
    contents: params.messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    generationConfig: {
      temperature: params.temperature,
      maxOutputTokens: params.maxTokens,
    },
  };
  const res = await fetch(`${def.baseUrl}/models/${cfg.model}:generateContent`, {
    method: "POST",
    signal,
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": cfg.apiKey,
    },
    body: JSON.stringify(body),
  });
  const data = (await parseJsonOrThrow(res)) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  return {
    text,
    usage: usageOrEstimate(
      data.usageMetadata?.promptTokenCount,
      data.usageMetadata?.candidatesTokenCount,
      params,
      text,
    ),
  };
}

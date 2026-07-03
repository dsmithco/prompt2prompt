import type { AppState } from "./types";

const KEY = "prompt2prompt:v1";

export const DEFAULT_STATE: AppState = {
  source: {
    providerId: "openai",
    model: "gpt-5.6-terra",
    apiKey: "",
    baseUrl: "",
    inputPerMTok: 2.5,
    outputPerMTok: 15,
  },
  dest: {
    providerId: "anthropic",
    model: "claude-haiku-4-5",
    apiKey: "",
    baseUrl: "",
    inputPerMTok: 1,
    outputPerMTok: 5,
  },
  systemPrompt: "",
  cases: [{ id: crypto.randomUUID(), user: "" }],
  settings: {
    threshold: 0.85,
    maxIterations: 4,
    maxTokens: 1024,
    temperature: 0.2,
    similarityMethod: "embedding",
    judgeTarget: "source",
  },
};

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      ...DEFAULT_STATE,
      ...parsed,
      source: { ...DEFAULT_STATE.source, ...parsed.source },
      dest: { ...DEFAULT_STATE.dest, ...parsed.dest },
      settings: { ...DEFAULT_STATE.settings, ...parsed.settings },
      cases: parsed.cases?.length ? parsed.cases : DEFAULT_STATE.cases,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;

export function saveState(state: AppState) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // storage full or unavailable; nothing to do
    }
  }, 300);
}

export function clearState() {
  localStorage.removeItem(KEY);
}

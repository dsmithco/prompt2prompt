import { useCallback, useEffect, useRef, useState } from "react";
import { EndpointCard } from "./components/EndpointCard";
import { PromptsPanel } from "./components/PromptsPanel";
import { RunView } from "./components/RunView";
import { SettingsPanel } from "./components/SettingsPanel";
import { runMigration } from "./optimizer";
import { detectLocalBackend } from "./providers";
import { loadEmbedder, onEmbedderStatus } from "./similarity";
import { loadState, saveState } from "./storage";
import type { AppState, LocalBackendInfo, RunState } from "./types";

export default function App() {
  const [state, setState] = useState<AppState>(loadState);
  const [run, setRun] = useState<RunState | null>(null);
  const [backend, setBackend] = useState<LocalBackendInfo>({
    active: false,
    customProviders: [],
  });
  const [, forceRender] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => saveState(state), [state]);

  useEffect(() => {
    detectLocalBackend().then(setBackend);
    return onEmbedderStatus(() => forceRender((n) => n + 1));
  }, []);

  // Warm the embedding model in the background once the user starts typing prompts.
  useEffect(() => {
    if (state.settings.similarityMethod === "embedding" && state.systemPrompt.length > 10) {
      loadEmbedder().catch(() => {});
    }
  }, [state.settings.similarityMethod, state.systemPrompt.length > 10]);

  const update = useCallback(<K extends keyof AppState>(key: K, value: AppState[K]) => {
    setState((s) => ({ ...s, [key]: value }));
  }, []);

  const validationError = validate(state, backend);
  const running = run?.status === "running";

  const start = async () => {
    if (validationError || running) return;
    const controller = new AbortController();
    abortRef.current = controller;
    await runMigration(state, controller.signal, { onUpdate: setRun });
  };

  const cancel = () => abortRef.current?.abort();

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            {"{p2p}"}
          </span>
          <span className="brand-name">Prompt2Prompt</span>
        </div>
        <nav className="topnav">
          {backend.active ? (
            <span className="badge badge-local" title="Served by the prompt2prompt binary">
              local mode
            </span>
          ) : (
            <span
              className="badge"
              title="Prompts and API keys never leave your browser. Calls go directly to the providers you configure."
            >
              runs 100% in your browser
            </span>
          )}
          <a href="https://github.com/dsmithco/prompt2prompt" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
      </header>

      <section className="hero">
        <h1>
          Move your prompt from one model to another.
          <span className="accent"> Keep the quality. Cut the cost.</span>
        </h1>
        <p className="hero-sub">
          Prompt2Prompt runs your system prompt and test prompts on a source model, then iterates
          the prompt on a destination model until the outputs are semantically equivalent, and
          shows you what 1,000 requests cost on each side. Everything happens in your browser:
          your prompts and API keys are stored locally and sent only to the providers you pick.
        </p>
      </section>

      <main className="layout">
        <div className="endpoints">
          <EndpointCard
            title="Source"
            hint="Where your prompt lives today."
            cfg={state.source}
            customProviders={backend.customProviders}
            onChange={(cfg) => update("source", cfg)}
          />
          <div className="flow-arrow" aria-hidden="true">
            <svg viewBox="0 0 48 24" width="48" height="24">
              <path
                d="M2 12h40m-8-8 8 8-8 8"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <EndpointCard
            title="Destination"
            hint="Where you want it to run."
            cfg={state.dest}
            customProviders={backend.customProviders}
            onChange={(cfg) => update("dest", cfg)}
          />
        </div>

        <PromptsPanel
          systemPrompt={state.systemPrompt}
          cases={state.cases}
          onSystemChange={(v) => update("systemPrompt", v)}
          onCasesChange={(cases) => update("cases", cases)}
        />

        <SettingsPanel settings={state.settings} onChange={(s) => update("settings", s)} />

        <div className="run-bar">
          {running ? (
            <button type="button" className="secondary-btn" onClick={cancel}>
              Cancel run
            </button>
          ) : (
            <button
              type="button"
              className="primary-btn"
              onClick={start}
              disabled={!!validationError}
            >
              Migrate prompt
            </button>
          )}
          {validationError && <span className="validation">{validationError}</span>}
        </div>

        <RunView state={state} run={run} />
      </main>

      <footer className="footer">
        <p>
          MIT licensed. Nothing leaves your browser except the API calls you configure. Your
          work is saved locally so a reload will not lose it.
        </p>
        <p>
          Prefer to run it yourself? The <code>prompt2prompt</code> binary serves this same UI
          locally, proxies provider calls, and supports custom endpoints with custom auth via Lua
          modules.{" "}
          <a
            href="https://github.com/dsmithco/prompt2prompt/releases"
            target="_blank"
            rel="noreferrer"
          >
            Download a release
          </a>
          .
        </p>
      </footer>
    </div>
  );
}

function validate(state: AppState, backend: LocalBackendInfo): string | null {
  if (!state.systemPrompt.trim()) return "Add a system prompt to migrate.";
  if (!state.cases.some((c) => c.user.trim())) return "Add at least one test prompt.";
  if (!state.source.model.trim()) return "Pick a source model.";
  if (!state.dest.model.trim()) return "Pick a destination model.";
  const needsKey = (providerId: string) =>
    !backend.customProviders.some((p) => p.id === providerId && p.keyOptional);
  if (!backend.active) {
    if (!state.source.apiKey.trim() && needsKey(state.source.providerId))
      return "Enter an API key for the source provider.";
    if (!state.dest.apiKey.trim() && needsKey(state.dest.providerId))
      return "Enter an API key for the destination provider.";
  }
  if (state.source.providerId === "custom" && !state.source.baseUrl.trim())
    return "Enter a base URL for the custom source provider.";
  if (state.dest.providerId === "custom" && !state.dest.baseUrl.trim())
    return "Enter a base URL for the custom destination provider.";
  return null;
}

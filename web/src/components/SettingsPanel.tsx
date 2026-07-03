import type { Settings } from "../types";
import { getEmbedderStatus } from "../similarity";

interface Props {
  settings: Settings;
  onChange(settings: Settings): void;
}

export function SettingsPanel({ settings, onChange }: Props) {
  const embedderStatus = getEmbedderStatus();
  return (
    <section className="card settings-card">
      <header className="card-head">
        <h2>Tuning</h2>
        <p className="hint">When mean similarity across all test prompts reaches the threshold, migration stops.</p>
      </header>

      <div className="settings-grid">
        <label className="field">
          <span>
            Similarity threshold: <strong>{Math.round(settings.threshold * 100)}%</strong>
          </span>
          <input
            type="range"
            min="0.5"
            max="0.99"
            step="0.01"
            value={settings.threshold}
            onChange={(e) => onChange({ ...settings, threshold: Number(e.target.value) })}
          />
        </label>

        <label className="field">
          <span>Max iterations</span>
          <input
            type="number"
            min="1"
            max="12"
            value={settings.maxIterations}
            onChange={(e) =>
              onChange({ ...settings, maxIterations: Math.max(1, Number(e.target.value)) })
            }
          />
        </label>

        <label className="field">
          <span>Max output tokens</span>
          <input
            type="number"
            min="64"
            step="64"
            value={settings.maxTokens}
            onChange={(e) =>
              onChange({ ...settings, maxTokens: Math.max(64, Number(e.target.value)) })
            }
          />
        </label>

        <label className="field">
          <span>Temperature</span>
          <input
            type="number"
            min="0"
            max="2"
            step="0.1"
            value={settings.temperature}
            onChange={(e) => onChange({ ...settings, temperature: Number(e.target.value) })}
          />
        </label>

        <label className="field">
          <span>Scoring method</span>
          <select
            value={settings.similarityMethod}
            onChange={(e) =>
              onChange({
                ...settings,
                similarityMethod: e.target.value as Settings["similarityMethod"],
              })
            }
          >
            <option value="embedding">Embeddings (MiniLM, in-browser)</option>
            <option value="llm-judge">LLM as judge</option>
            <option value="lexical">Lexical (fast, no download)</option>
          </select>
        </label>

        {settings.similarityMethod === "llm-judge" && (
          <label className="field">
            <span>Judge runs on</span>
            <select
              value={settings.judgeTarget}
              onChange={(e) =>
                onChange({ ...settings, judgeTarget: e.target.value as Settings["judgeTarget"] })
              }
            >
              <option value="source">Source model</option>
              <option value="dest">Destination model</option>
            </select>
          </label>
        )}
      </div>

      {settings.similarityMethod === "embedding" && (
        <p className="micro">
          {embedderStatus === "ready"
            ? "Embedding model loaded and cached."
            : "First run downloads a ~25 MB sentence-embedding model (all-MiniLM-L6-v2), then it is cached by your browser. Falls back to lexical similarity if it cannot load."}
        </p>
      )}

      {settings.similarityMethod === "llm-judge" && (
        <p className="micro">
          The judge model scores each output pair 0 to 100 and names the concrete gaps; its notes
          are shown per case and fed to the prompt rewriter. Adds one judge call per test prompt
          per iteration. Falls back to embeddings if a judge call fails.
        </p>
      )}
    </section>
  );
}

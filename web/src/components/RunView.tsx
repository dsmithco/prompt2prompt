import { useState } from "react";
import { formatUSD, summarizeCost } from "../cost";
import type { AppState, Iteration, RunState } from "../types";

interface Props {
  state: AppState;
  run: RunState | null;
}

function pct(x: number | null | undefined): string {
  return x === null || x === undefined ? "n/a" : `${(x * 100).toFixed(1)}%`;
}

function CostCards({ state, run }: Props) {
  if (!run) return null;
  const best =
    run.bestIteration !== null ? run.iterations[run.bestIteration] : undefined;
  const sourceCost = summarizeCost(run.sourceResults, state.source);
  const destCost = best ? summarizeCost(best.results, state.dest) : null;
  if (!sourceCost || !destCost) return null;

  const delta = sourceCost.costPer1k - destCost.costPer1k;
  const savingsPct = sourceCost.costPer1k > 0 ? (delta / sourceCost.costPer1k) * 100 : 0;

  return (
    <div className="cost-grid">
      <div className="cost-card">
        <span className="cost-label">Source · {state.source.model}</span>
        <span className="cost-value">{formatUSD(sourceCost.costPer1k)}</span>
        <span className="cost-sub">
          per 1,000 requests · ~{Math.round(sourceCost.avgInputTokens)} in /{" "}
          {Math.round(sourceCost.avgOutputTokens)} out tokens
          {sourceCost.estimated ? " (est.)" : ""}
        </span>
      </div>
      <div className="cost-card">
        <span className="cost-label">Destination · {state.dest.model}</span>
        <span className="cost-value">{formatUSD(destCost.costPer1k)}</span>
        <span className="cost-sub">
          per 1,000 requests · ~{Math.round(destCost.avgInputTokens)} in /{" "}
          {Math.round(destCost.avgOutputTokens)} out tokens
          {destCost.estimated ? " (est.)" : ""}
        </span>
      </div>
      <div className={`cost-card ${delta >= 0 ? "good" : "bad"}`}>
        <span className="cost-label">{delta >= 0 ? "Savings" : "Added cost"}</span>
        <span className="cost-value">
          {formatUSD(Math.abs(delta))}
          <em> / 1k req</em>
        </span>
        <span className="cost-sub">
          {delta >= 0 ? "-" : "+"}
          {Math.abs(savingsPct).toFixed(1)}% vs. source at {pct(best?.meanSimilarity)} similarity
        </span>
      </div>
    </div>
  );
}

function IterationDetail({ iteration, state, run }: { iteration: Iteration; state: AppState; run: RunState }) {
  return (
    <div className="iteration-detail">
      {iteration.results.map((r, i) => {
        const testCase = state.cases[i];
        const ref = run.sourceResults[i];
        return (
          <details key={r.caseId} className="case-detail">
            <summary>
              <span className="case-name">Case {i + 1}</span>
              <span className={`sim-badge ${classify(r.similarity, state.settings.threshold)}`}>
                {pct(r.similarity)}
              </span>
              <span className="case-preview">{testCase?.user.slice(0, 80)}</span>
            </summary>
            <div className="compare-grid">
              <div>
                <h4>Source · {state.source.model}</h4>
                <pre>{ref?.output ?? ""}</pre>
              </div>
              <div>
                <h4>Destination · {state.dest.model}</h4>
                <pre>{r.output}</pre>
              </div>
            </div>
          </details>
        );
      })}
    </div>
  );
}

function classify(sim: number | null, threshold: number): string {
  if (sim === null) return "";
  if (sim >= threshold) return "pass";
  if (sim >= threshold - 0.1) return "close";
  return "fail";
}

export function RunView({ state, run }: Props) {
  const [copied, setCopied] = useState(false);
  const [openIteration, setOpenIteration] = useState<number | null>(null);

  if (!run || (run.status === "idle" && !run.iterations.length)) return null;

  const best = run.bestIteration !== null ? run.iterations[run.bestIteration] : undefined;
  const reachedThreshold = !!best && best.meanSimilarity >= state.settings.threshold;

  const copyPrompt = async () => {
    if (!best) return;
    await navigator.clipboard.writeText(best.systemPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <section className="card run-view" aria-live="polite">
      <header className="card-head">
        <h2>
          {run.status === "running" && <span className="spinner" aria-hidden="true" />}
          {run.status === "running"
            ? run.phase
            : run.status === "done"
              ? reachedThreshold
                ? "Migration complete: threshold reached"
                : "Migration finished: best effort below threshold"
              : run.status === "cancelled"
                ? "Run cancelled"
                : "Run failed"}
        </h2>
        {run.error && <p className="error-text">{run.error}</p>}
        {run.similarityMethodUsed === "lexical" &&
          state.settings.similarityMethod === "embedding" && (
            <p className="hint">Embedding model unavailable; scores used lexical fallback.</p>
          )}
      </header>

      {run.iterations.length > 0 && (
        <>
          <div className="iteration-timeline" role="list">
            {run.iterations.map((it) => (
              <button
                key={it.index}
                type="button"
                role="listitem"
                className={`timeline-node ${classify(it.meanSimilarity, state.settings.threshold)} ${
                  openIteration === it.index ? "open" : ""
                } ${run.bestIteration === it.index ? "best" : ""}`}
                onClick={() =>
                  setOpenIteration(openIteration === it.index ? null : it.index)
                }
              >
                <span className="timeline-label">Iter {it.index + 1}</span>
                <span className="timeline-score">{pct(it.meanSimilarity)}</span>
                {run.bestIteration === it.index && <span className="timeline-best">best</span>}
              </button>
            ))}
          </div>

          {openIteration !== null && run.iterations[openIteration] && (
            <IterationDetail
              iteration={run.iterations[openIteration]}
              state={state}
              run={run}
            />
          )}
        </>
      )}

      {run.status === "done" && best && (
        <>
          <CostCards state={state} run={run} />
          <div className="migrated-prompt">
            <div className="migrated-head">
              <h3>Migrated system prompt for {state.dest.model}</h3>
              <button type="button" className="ghost-btn" onClick={copyPrompt}>
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre>{best.systemPrompt}</pre>
            {best.systemPrompt === state.systemPrompt && (
              <p className="micro">
                The original prompt already met the threshold; no rewrite was needed.
              </p>
            )}
          </div>
        </>
      )}

      <details className="run-log">
        <summary>Run log ({run.log.length})</summary>
        <ul>
          {run.log.map((entry, i) => (
            <li key={i} className={`log-${entry.kind}`}>
              <span className="log-time">
                {new Date(entry.at).toLocaleTimeString()}
              </span>{" "}
              {entry.text}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

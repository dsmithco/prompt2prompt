import { callChat } from "./providers";
import { compareTexts } from "./similarity";
import type {
  AppState,
  CaseResult,
  Iteration,
  RunState,
  SimilarityMethod,
  TestCase,
} from "./types";

export interface RunCallbacks {
  onUpdate(run: RunState): void;
}

function log(run: RunState, kind: RunState["log"][number]["kind"], text: string) {
  run.log = [...run.log, { at: Date.now(), kind, text }];
}

function clone(run: RunState): RunState {
  return { ...run, log: [...run.log], iterations: [...run.iterations] };
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

const OPTIMIZER_SYSTEM = `You are a prompt migration engineer. Your job is to adapt a system prompt written for one LLM so that a different target model produces outputs matching the reference outputs of the original model. You rewrite prompts; you never answer the underlying task yourself.`;

function buildOptimizerPrompt(
  originalSystem: string,
  currentSystem: string,
  destModel: string,
  cases: TestCase[],
  sourceResults: CaseResult[],
  destResults: CaseResult[],
  threshold: number,
): string {
  const caseBlocks = cases
    .map((c, i) => {
      const ref = sourceResults[i]?.output ?? "";
      const got = destResults[i]?.output ?? "";
      const sim = destResults[i]?.similarity;
      return `<case index="${i + 1}" similarity="${sim === null || sim === undefined ? "n/a" : sim.toFixed(3)}">
<user_prompt>
${c.user.slice(0, 4000)}
</user_prompt>
<reference_output>
${ref.slice(0, 4000)}
</reference_output>
<target_output>
${got.slice(0, 4000)}
</target_output>
</case>`;
    })
    .join("\n\n");

  return `The system prompt below was written for a different model. It is now being run on "${destModel}", and the outputs must match the reference outputs (produced by the original model) with a semantic similarity of at least ${threshold.toFixed(2)}.

<original_system_prompt>
${originalSystem}
</original_system_prompt>

<current_system_prompt>
${currentSystem}
</current_system_prompt>

Here are the test cases, the reference outputs, and what "${destModel}" currently produces with the current system prompt:

${caseBlocks}

Rewrite the system prompt for "${destModel}" so its outputs move closer to the reference outputs on every case. Preserve the original intent, constraints, and persona. Address concrete gaps you can see: length, tone, structure, formatting, level of detail, and any instructions the target model is over- or under-following. You may add explicit style/format guidance the target model needs, and remove or rephrase instructions it misinterprets.

Return ONLY the new system prompt wrapped in <system_prompt></system_prompt> tags, with no commentary before or after.`;
}

function parseOptimizedPrompt(text: string): string | null {
  const match = text.match(/<system_prompt>([\s\S]*?)<\/system_prompt>/);
  if (match) return match[1].trim();
  // Model sometimes forgets the tags; if the reply looks like a bare prompt, use it.
  const trimmed = text.trim();
  if (trimmed && !/^(i |sorry|here)/i.test(trimmed.slice(0, 6))) return trimmed;
  return null;
}

export async function runMigration(
  state: AppState,
  signal: AbortSignal,
  callbacks: RunCallbacks,
): Promise<RunState> {
  const run: RunState = {
    status: "running",
    phase: "Generating reference outputs",
    sourceResults: [],
    iterations: [],
    bestIteration: null,
    log: [],
    startedAt: Date.now(),
  };
  const emit = () => callbacks.onUpdate(clone(run));
  const { settings, cases } = state;
  let methodUsed: SimilarityMethod = settings.similarityMethod;

  const chatParams = (system: string, user: string) => ({
    system,
    messages: [{ role: "user" as const, content: user }],
    maxTokens: settings.maxTokens,
    temperature: settings.temperature,
  });

  try {
    log(run, "info", `Running ${cases.length} test case(s) on source: ${state.source.model}`);
    emit();

    run.sourceResults = await mapLimit(cases, 2, async (c, i) => {
      const result = await callChat(state.source, chatParams(state.systemPrompt, c.user), signal);
      log(run, "call", `Source case ${i + 1}: ${result.usage.outputTokens} output tokens`);
      emit();
      return { caseId: c.id, output: result.text, usage: result.usage, similarity: null };
    });

    let currentSystem = state.systemPrompt;
    let bestScore = -1;

    for (let iter = 0; iter < settings.maxIterations; iter++) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      run.phase = `Iteration ${iter + 1} of ${settings.maxIterations}: running destination`;
      log(run, "info", `Iteration ${iter + 1}: running destination model ${state.dest.model}`);
      emit();

      const results = await mapLimit(cases, 2, async (c, i) => {
        const result = await callChat(state.dest, chatParams(currentSystem, c.user), signal);
        const cmp = await compareTexts(
          run.sourceResults[i].output,
          result.text,
          settings.similarityMethod,
        );
        methodUsed = cmp.methodUsed;
        log(run, "score", `Case ${i + 1}: similarity ${(cmp.score * 100).toFixed(1)}%`);
        emit();
        return { caseId: c.id, output: result.text, usage: result.usage, similarity: cmp.score };
      });

      const mean = results.reduce((s, r) => s + (r.similarity ?? 0), 0) / results.length;
      const iteration: Iteration = {
        index: iter,
        systemPrompt: currentSystem,
        results,
        meanSimilarity: mean,
      };
      run.iterations.push(iteration);
      run.similarityMethodUsed = methodUsed;
      if (mean > bestScore) {
        bestScore = mean;
        run.bestIteration = iter;
      }
      log(run, "score", `Iteration ${iter + 1} mean similarity: ${(mean * 100).toFixed(1)}%`);
      emit();

      if (mean >= settings.threshold) {
        log(run, "done", `Threshold ${(settings.threshold * 100).toFixed(0)}% reached.`);
        break;
      }
      if (iter === settings.maxIterations - 1) {
        log(
          run,
          "info",
          `Max iterations reached. Best mean similarity: ${(bestScore * 100).toFixed(1)}%`,
        );
        break;
      }

      run.phase = `Iteration ${iter + 1}: optimizing prompt for ${state.dest.model}`;
      log(run, "optimize", "Asking destination model to rewrite the system prompt...");
      emit();

      const optimizerResult = await callChat(
        state.dest,
        {
          system: OPTIMIZER_SYSTEM,
          messages: [
            {
              role: "user",
              content: buildOptimizerPrompt(
                state.systemPrompt,
                currentSystem,
                state.dest.model,
                cases,
                run.sourceResults,
                results,
                settings.threshold,
              ),
            },
          ],
          maxTokens: Math.max(settings.maxTokens, 2048),
          temperature: settings.temperature,
        },
        signal,
      );
      const optimized = parseOptimizedPrompt(optimizerResult.text);
      if (!optimized) {
        log(run, "error", "Optimizer did not return a usable prompt; stopping.");
        break;
      }
      currentSystem = optimized;
    }

    run.status = "done";
    run.phase = "Complete";
    run.finishedAt = Date.now();
    emit();
    return run;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      run.status = "cancelled";
      run.phase = "Cancelled";
      log(run, "info", "Run cancelled.");
    } else {
      run.status = "error";
      run.phase = "Error";
      run.error = err instanceof Error ? err.message : String(err);
      log(run, "error", run.error);
    }
    run.finishedAt = Date.now();
    emit();
    return run;
  }
}

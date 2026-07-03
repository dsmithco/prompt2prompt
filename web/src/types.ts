export type Role = "user" | "assistant";

export interface ChatMessage {
  role: Role;
  content: string;
}

export interface ModelInfo {
  id: string;
  label?: string;
  /** USD per 1M input tokens */
  inputPerMTok: number;
  /** USD per 1M output tokens */
  outputPerMTok: number;
}

export type ProviderKind = "anthropic" | "openai" | "google" | "openai-compatible" | "lua";

export interface ProviderDef {
  id: string;
  label: string;
  kind: ProviderKind;
  baseUrl: string;
  keyName: string;
  docsUrl?: string;
  models: ModelInfo[];
  /** Lua providers (local mode) may not need a key from the browser */
  keyOptional?: boolean;
}

export interface EndpointConfig {
  providerId: string;
  model: string;
  apiKey: string;
  /** Only used for the "custom" provider */
  baseUrl: string;
  /** USD per 1M tokens; editable so pricing never goes stale */
  inputPerMTok: number;
  outputPerMTok: number;
}

export interface TestCase {
  id: string;
  user: string;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  estimated: boolean;
}

export interface ChatResult {
  text: string;
  usage: Usage;
}

export interface CaseResult {
  caseId: string;
  output: string;
  usage: Usage;
  similarity: number | null;
  /** Present when an LLM judge scored this case */
  reasoning?: string;
}

export interface Iteration {
  index: number;
  systemPrompt: string;
  results: CaseResult[];
  meanSimilarity: number;
}

export type SimilarityMethod = "embedding" | "lexical" | "llm-judge";

export interface Settings {
  threshold: number;
  maxIterations: number;
  maxTokens: number;
  temperature: number;
  similarityMethod: SimilarityMethod;
  /** Which configured endpoint acts as the judge when similarityMethod is llm-judge */
  judgeTarget: "source" | "dest";
}

export interface LogEntry {
  at: number;
  kind: "info" | "call" | "score" | "optimize" | "done" | "error";
  text: string;
}

export type RunStatus = "idle" | "running" | "done" | "error" | "cancelled";

export interface RunState {
  status: RunStatus;
  phase: string;
  error?: string;
  similarityMethodUsed?: SimilarityMethod;
  sourceResults: CaseResult[];
  iterations: Iteration[];
  bestIteration: number | null;
  log: LogEntry[];
  startedAt?: number;
  finishedAt?: number;
}

export interface AppState {
  source: EndpointConfig;
  dest: EndpointConfig;
  systemPrompt: string;
  cases: TestCase[];
  settings: Settings;
}

export interface LocalBackendInfo {
  active: boolean;
  version?: string;
  customProviders: ProviderDef[];
}

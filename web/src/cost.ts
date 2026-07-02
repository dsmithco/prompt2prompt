import type { CaseResult, EndpointConfig } from "./types";

export interface CostSummary {
  avgInputTokens: number;
  avgOutputTokens: number;
  costPerRequest: number;
  costPer1k: number;
  estimated: boolean;
}

export function summarizeCost(results: CaseResult[], cfg: EndpointConfig): CostSummary | null {
  if (!results.length) return null;
  const avgIn = results.reduce((s, r) => s + r.usage.inputTokens, 0) / results.length;
  const avgOut = results.reduce((s, r) => s + r.usage.outputTokens, 0) / results.length;
  const perRequest = (avgIn * cfg.inputPerMTok + avgOut * cfg.outputPerMTok) / 1_000_000;
  return {
    avgInputTokens: avgIn,
    avgOutputTokens: avgOut,
    costPerRequest: perRequest,
    costPer1k: perRequest * 1000,
    estimated: results.some((r) => r.usage.estimated),
  };
}

export function formatUSD(value: number): string {
  if (value >= 100) return `$${value.toFixed(0)}`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  return `$${value.toFixed(4)}`;
}

import type { SimilarityMethod } from "./types";

/**
 * Semantic similarity between two texts.
 *
 * Primary method: sentence embeddings from all-MiniLM-L6-v2 (a BERT-family
 * sentence-transformer) running fully in the browser via Transformers.js
 * (WASM/WebGPU). The ~25 MB model is downloaded once and cached by the
 * browser. Fallback: a lexical cosine over word counts blended with
 * character-trigram overlap, for environments where the model can't load.
 */

type FeatureExtractor = (
  texts: string[],
  opts: { pooling: "mean"; normalize: boolean },
) => Promise<{ tolist(): number[][] }>;

let extractorPromise: Promise<FeatureExtractor> | null = null;

export type EmbedderStatus = "unloaded" | "loading" | "ready" | "failed";
let embedderStatus: EmbedderStatus = "unloaded";
const statusListeners = new Set<(s: EmbedderStatus) => void>();

export function getEmbedderStatus(): EmbedderStatus {
  return embedderStatus;
}

export function onEmbedderStatus(fn: (s: EmbedderStatus) => void): () => void {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

function setStatus(s: EmbedderStatus) {
  embedderStatus = s;
  statusListeners.forEach((fn) => fn(s));
}

export function loadEmbedder(): Promise<FeatureExtractor> {
  if (!extractorPromise) {
    setStatus("loading");
    extractorPromise = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      // Everything stays client-side; models come from the HF CDN and are cached.
      env.allowLocalModels = false;
      const pipe = (await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", {
        dtype: "q8",
      })) as unknown as FeatureExtractor;
      setStatus("ready");
      return pipe;
    })().catch((err) => {
      setStatus("failed");
      extractorPromise = null;
      throw err;
    });
  }
  return extractorPromise;
}

function chunkText(text: string, size = 1200): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= size) return [trimmed || " "];
  const chunks: string[] = [];
  for (let i = 0; i < trimmed.length; i += size) {
    chunks.push(trimmed.slice(i, i + size));
  }
  return chunks;
}

function meanVector(vectors: number[][]): number[] {
  const dim = vectors[0].length;
  const out = new Array<number>(dim).fill(0);
  for (const v of vectors) for (let i = 0; i < dim; i++) out[i] += v[i];
  let norm = 0;
  for (let i = 0; i < dim; i++) {
    out[i] /= vectors.length;
    norm += out[i] * out[i];
  }
  norm = Math.sqrt(norm) || 1;
  return out.map((x) => x / norm);
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

async function embedText(extractor: FeatureExtractor, text: string): Promise<number[]> {
  const chunks = chunkText(text);
  const result = await extractor(chunks, { pooling: "mean", normalize: true });
  return meanVector(result.tolist());
}

export async function embeddingSimilarity(a: string, b: string): Promise<number> {
  const extractor = await loadEmbedder();
  const [va, vb] = await Promise.all([embedText(extractor, a), embedText(extractor, b)]);
  // Cosine of normalized vectors is in [-1, 1]; clamp to [0, 1] for display.
  return Math.max(0, Math.min(1, cosine(va, vb)));
}

// ---------------------------------------------------------------------------
// Lexical fallback
// ---------------------------------------------------------------------------

function wordCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const w of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (!w) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return counts;
}

function countCosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [w, c] of a) {
    na += c * c;
    const cb = b.get(w);
    if (cb) dot += c * cb;
  }
  for (const [, c] of b) nb += c * c;
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function trigrams(text: string): Set<string> {
  const s = text.toLowerCase().replace(/\s+/g, " ").trim();
  const grams = new Set<string>();
  for (let i = 0; i < s.length - 2; i++) grams.add(s.slice(i, i + 3));
  return grams;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const g of a) if (b.has(g)) inter++;
  return inter / (a.size + b.size - inter);
}

export function lexicalSimilarity(a: string, b: string): number {
  const wc = countCosine(wordCounts(a), wordCounts(b));
  const tj = jaccard(trigrams(a), trigrams(b));
  return 0.6 * wc + 0.4 * tj;
}

// ---------------------------------------------------------------------------
// Combined entry point
// ---------------------------------------------------------------------------

export async function compareTexts(
  a: string,
  b: string,
  method: SimilarityMethod,
): Promise<{ score: number; methodUsed: SimilarityMethod }> {
  if (method === "embedding") {
    try {
      return { score: await embeddingSimilarity(a, b), methodUsed: "embedding" };
    } catch {
      return { score: lexicalSimilarity(a, b), methodUsed: "lexical" };
    }
  }
  return { score: lexicalSimilarity(a, b), methodUsed: "lexical" };
}

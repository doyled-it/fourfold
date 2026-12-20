import { data } from "../scoring/data";

export const CHARS_PER_TOKEN = 3.5;
// Deliberately half of the command line tool's 400_000: the browser has no
// summarize fallback for a text that is too long, so the page asks for a trim.
export const DEFAULT_CHAR_LIMIT = 200_000;

// Same table as MODEL_LIMITS in fourfold/extract/length.py: the stated context
// window times 0.6 (room for prompt and answer) times 3.5 characters per token.
export const MODEL_LIMITS: Readonly<Record<string, number>> = {
  "gpt-4o": 268_800,
  "gpt-4.1": 2_100_000,
  claude: 420_000,
  llama3: 16_800,
  qwen: 67_200,
  gemma: 16_800,
};

/**
 * Characters a document may use for `modelName`. The longest matching prefix
 * wins. A vendor prefix such as `openai/` (OpenRouter ids) is ignored.
 */
export function charLimitFor(modelName: string | null): number {
  if (!modelName) return DEFAULT_CHAR_LIMIT;
  const name = modelName.toLowerCase().replace(/^[^/]+\//, "");
  let best: string | null = null;
  for (const prefix of Object.keys(MODEL_LIMITS)) {
    if (name.startsWith(prefix) && (best === null || prefix.length > best.length)) {
      best = prefix;
    }
  }
  return best === null ? DEFAULT_CHAR_LIMIT : (MODEL_LIMITS[best] as number);
}

export interface LengthCheck {
  ok: boolean;
  chars: number;
  limit: number;
}

export function checkLength(text: string, limit: number): LengthCheck {
  let chars = 0;
  for (const _ of text) chars += 1;
  return { ok: chars <= limit, chars, limit };
}

/** Model calls for a run set: ceil(propositions / batch) per test per run. */
export function estimateCalls(runs: number, tests: readonly string[], batchSize: number): number {
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new RangeError("The batch size must be a whole number of at least 1.");
  }
  let perRun = 0;
  for (const key of tests) {
    const spec = data.tests[key];
    if (!spec) throw new RangeError(`Unknown test "${key}".`);
    perRun += Math.ceil(spec.propositions.length / batchSize);
  }
  return perRun * runs;
}

/** Rough input size: the document is sent in full with every call. */
export function estimateInputTokens(chars: number, calls: number): number {
  return Math.round(chars / CHARS_PER_TOKEN) * calls;
}

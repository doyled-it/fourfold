// The shared scoring data file, imported unchanged from the repository. It is
// the single source of the propositions, the answer scale, the formula and the
// confidence limits. See docs/scoring-data.md.
import raw from "../../../fourfold/data/fourfold-data.json";

export interface ScaleEntry {
  id: string;
  label: string;
  weight: number;
}

export interface Proposition {
  id: number;
  text: string;
  weights: Record<string, number>;
}

export interface TestSpec {
  name: string;
  axes: string[];
  propositions: Proposition[];
}

export interface DirectPrompt {
  question: string;
  low: string;
  high: string;
  topic: string;
}

/** Method 1, direct passage placement. See docs/scoring-data.md. */
export interface DirectSpec {
  prompt_version: number;
  batch_size: number;
  scale: { min: number; max: number; centre: number; divisor: number };
  min_scored: number;
  min_scored_floor: number;
  samples: { extreme: number; random: number };
  splitter: { min_words: number; max_chars: number; abbreviations: string[] };
  agreement: { min_gap: number };
  prompts: Record<string, DirectPrompt>;
  axes: Record<string, Record<string, { prompt: string; sign: number }>>;
}

export interface ScoringData {
  version: number;
  scale: { answers: ScaleEntry[]; basis: ScaleEntry[] };
  formula: { axis_scale: number; rule: string };
  confidence: { min_evidence_share: number; min_evidence_floor: number; max_spread: number; range_z: number };
  tests: Record<string, TestSpec>;
  direct: DirectSpec;
}

export const data = raw as unknown as ScoringData;

export const answerWeights: Record<string, number> = Object.fromEntries(
  data.scale.answers.map((a) => [a.id, a.weight]),
);

export const basisWeights: Record<string, number> = Object.fromEntries(
  data.scale.basis.map((b) => [b.id, b.weight]),
);

export const answerIds: string[] = data.scale.answers.map((a) => a.id);
export const basisIds: string[] = data.scale.basis.map((b) => b.id);

/** Test keys in data-file order (compass first, then sapply). */
export const testKeys: string[] = Object.keys(data.tests);

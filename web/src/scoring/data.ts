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

export interface ScoringData {
  version: number;
  scale: { answers: ScaleEntry[]; basis: ScaleEntry[] };
  formula: { axis_scale: number; rule: string };
  confidence: { min_evidence_share: number; max_spread: number; range_z: number };
  tests: Record<string, TestSpec>;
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

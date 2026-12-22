// Result sets for the compare view. The questionnaire and direct means come from the
// real-data table in the approved mockup (Mussolini, Mao, Bakunin, Kropotkin, Sumner,
// Bastiat, Political Compass). Ranges, evidence shares and passage counts are
// illustrative, as in the mockup. Lenin (What Is To Be Done) is the disagree case and
// "Plain questionnaire" has no direct block (schema 2), to prove mixed sets work.
import type { AxisResult, ResultDict } from "../../src/scoring/aggregate";
import type { DirectAxis, DirectBlock } from "../../src/scoring/direct";

type QRow = [mean: number, lo: number, hi: number, share: number, runs: [number, number, number]];
type DRow = [mean: number, lo: number, hi: number, scored: number];

export interface SetSpec {
  file: string;
  source: string;
  econ: [QRow, DRow];
  social: [QRow, DRow];
  noDirect?: boolean;
}

export const SETS: SetSpec[] = [
  { file: "mussolini", source: "Mussolini, Doctrine of Fascism", econ: [[0.7, 0.6, 0.8, 0.64, [0.8, 0.6, 0.7]], [1.5, 1.0, 2.0, 38]], social: [[4.5, 3.6, 5.3, 0.62, [3.7, 4.5, 5.2]], [4.8, 4.7, 4.8, 200]] },
  { file: "mao", source: "Mao, People's Democratic Dictatorship", econ: [[-2.8, -5.1, -0.6, 0.51, [-2.5, -3.2, -2.8]], [-7.1, -7.2, -7.0, 92]], social: [[0.5, -2.7, 3.8, 0.38, [0.4, 0.5, 0.7]], [3.2, 3.1, 3.4, 154]] },
  { file: "bakunin", source: "Bakunin, God and the State", econ: [[-5.3, -6.0, -4.7, 0.64, [-4.7, -5.9, -5.3]], [-5.3, -5.6, -5.0, 19]], social: [[-7.4, -7.8, -6.9, 0.47, [-7.8, -7.4, -6.9]], [-2.6, -2.6, -2.5, 135]] },
  { file: "kropotkin", source: "Kropotkin, Conquest of Bread", econ: [[-6.9, -7.5, -6.2, 0.68, [-6.3, -7.4, -6.9]], [-6.5, -6.6, -6.4, 181]], social: [[-6.6, -7.4, -5.7, 0.54, [-7.3, -6.6, -5.8]], [-1.1, -1.4, -0.7, 108]] },
  { file: "sumner", source: "Sumner, What Social Classes Owe", econ: [[4.2, 3.6, 4.7, 0.58, [4.7, 3.7, 4.2]], [2.0, 1.8, 2.1, 108]], social: [[-2.5, -2.8, -2.1, 0.4, [-2.8, -2.5, -2.2]], [-2.1, -2.3, -2.0, 150]] },
  { file: "bastiat", source: "Bastiat, The Law", econ: [[1.7, 0.9, 2.4, 0.54, [2.3, 1.0, 1.7]], [2.2, 2.1, 2.3, 116]], social: [[-4.0, -4.8, -3.2, 0.48, [-4.7, -4.0, -3.3]], [-2.3, -2.4, -2.2, 208]] },
  { file: "lenin", source: "Lenin, What Is To Be Done", econ: [[-6.0, -7.0, -5.0, 0.5, [-6.0, -5.5, -6.5]], [-5.5, -5.8, -5.2, 120]], social: [[3.0, 2.0, 4.0, 0.5, [2.5, 3.0, 3.5]], [-3.0, -3.3, -2.7, 130]] },
  { file: "plain", source: "Plain questionnaire", econ: [[2.0, 1.0, 3.0, 0.5, [2, 2, 2]], [0, 0, 0, 0]], social: [[2.0, 1.0, 3.0, 0.5, [2, 2, 2]], [0, 0, 0, 0]], noDirect: true },
];

const qAxis = ([mean, lo, hi, share, runs]: QRow): AxisResult => ({
  mean,
  spread: 0.5,
  min: Math.min(...runs),
  max: Math.max(...runs),
  per_run: [...runs],
  evidence_share: share,
  range: [lo, hi],
  thin: share < 0.4,
  low_confidence: share < 0.4,
  not_enough_evidence: false,
});

const dAxis = ([mean, lo, hi, scored]: DRow): DirectAxis => ({
  mean,
  spread: null,
  min: mean,
  max: mean,
  per_run: [mean],
  evidence_share: Math.round((scored / 385) * 1000) / 1000,
  range: [lo, hi],
  thin: scored < 20,
  low_confidence: scored < 20,
  not_enough_evidence: false,
  n_scored: scored,
  n_passages: 385,
  passage_sd: 1.4,
});

export function resultFor(spec: SetSpec): ResultDict {
  const result: ResultDict = {
    schema: spec.noDirect ? 2 : 3,
    source: spec.source,
    model: "anthropic / claude-sonnet-5-5",
    runs: 3,
    seed: 7,
    tests: {
      compass: {
        name: "Political Compass",
        low_confidence: false,
        reasons: [],
        quotes_unverified: 0,
        axes: { economic: qAxis(spec.econ[0]), social: qAxis(spec.social[0]) },
        propositions: [],
      },
    },
  };
  if (!spec.noDirect) {
    const block: DirectBlock = {
      model: "anthropic / claude-sonnet-5-5",
      prompt_version: 1,
      batch_size: 1,
      calls: 1155,
      seed: 7,
      passages: 385,
      tests: { compass: { name: "Political Compass", low_confidence: false, reasons: [], axes: { economic: dAxis(spec.econ[1]), social: dAxis(spec.social[1]) } } },
      samples: [],
    };
    result.methods = { direct: block };
  }
  return result;
}

export const compareResults = (): ResultDict[] => SETS.map(resultFor);

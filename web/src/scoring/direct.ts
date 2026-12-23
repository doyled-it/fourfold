// Direct passage placement, the aggregation half. The twin of aggregate_axis in
// fourfold/scoring/direct.py, pinned by fourfold/data/golden-direct.json. The
// prompt and the model calls belong to the site integration, not to this file.
import { data } from "./data";

export interface DirectAxis {
  mean: number | null;
  spread: number | null;
  min: number | null;
  max: number | null;
  per_run: (number | null)[];
  evidence_share: number;
  range: [number, number] | null;
  thin: boolean;
  low_confidence: boolean;
  not_enough_evidence: boolean;
  n_scored: number;
  n_passages: number;
  passage_sd: number | null;
}

export interface DirectTestResult {
  name: string;
  low_confidence: boolean;
  reasons: string[];
  axes: Record<string, DirectAxis>;
}

export interface DirectSample {
  prompt: string;
  id: number;
  text: string;
  score: number;
}

/** The `methods.direct` block of a schema 3 result file. */
export interface DirectBlock {
  model: string | null;
  prompt_version: number;
  batch_size: number;
  calls: number;
  seed: number;
  passages: number;
  tests: Record<string, DirectTestResult>;
  samples: DirectSample[];
}

/**
 * One axis from the passage scores (null for a passage the model left out). The
 * mean of the scored passages is mapped to the -10 to +10 scale. The range is
 * mean +- range_z * sd / sqrt(n), clipped to the scale; with one scored passage it
 * is the whole scale.
 */
export function aggregateDirectAxis(scores: readonly (number | null)[], sign: number): DirectAxis {
  const spec = data.direct;
  const scale = data.formula.axis_scale;
  const scored = scores.filter((s): s is number => s !== null);
  const nScored = scored.length;
  const nPassages = scores.length;
  const share = nPassages ? nScored / nPassages : 0;
  const thin = nScored < spec.min_scored;
  const hidden = nScored < spec.min_scored_floor;
  if (nScored === 0) {
    return {
      mean: null,
      spread: null,
      min: null,
      max: null,
      per_run: [null],
      evidence_share: share,
      range: null,
      thin,
      low_confidence: true,
      not_enough_evidence: true,
      n_scored: 0,
      n_passages: nPassages,
      passage_sd: null,
    };
  }
  let sum = 0;
  for (const s of scored) sum += s;
  const avg = sum / nScored;
  const mean = (sign * (avg - spec.scale.centre)) / spec.scale.divisor;
  let sd: number | null = null;
  let range: [number, number] = [-scale, scale];
  if (nScored > 1) {
    let sq = 0;
    for (const s of scored) sq += (s - avg) ** 2;
    sd = Math.sqrt(sq / (nScored - 1)) / spec.scale.divisor;
    const half = (data.confidence.range_z * sd) / Math.sqrt(nScored);
    range = [Math.max(-scale, mean - half), Math.min(scale, mean + half)];
  }
  return {
    mean,
    spread: null,
    min: mean,
    max: mean,
    per_run: [mean],
    evidence_share: share,
    range,
    thin,
    low_confidence: thin || hidden,
    not_enough_evidence: hidden,
    n_scored: nScored,
    n_passages: nPassages,
    passage_sd: sd,
  };
}

/** Python's `f"{share:.0%}"`: round half to even, so a text and a CLI run word a reason alike. */
export function percentText(share: number): string {
  const r = share * 100;
  const floor = Math.floor(r);
  const diff = r - floor;
  const up = diff > 0.5 || (diff === 0.5 && floor % 2 === 1);
  return `${up ? floor + 1 : floor}%`;
}

/** The reason an axis gives, as in `_reasons` of fourfold/scoring/direct.py. */
export function directReason(name: string, axis: string, a: DirectAxis): string[] {
  const spec = data.direct;
  const label = `${name}, ${axis} axis`;
  if (a.n_scored === 0) {
    return [`${label}: not enough evidence. The model scored none of the ${a.n_passages} passages on this axis, so it has no score.`];
  }
  const detail = `Only ${a.n_scored} of ${a.n_passages} passages (${percentText(a.evidence_share)}) were scored on this axis`;
  if (a.not_enough_evidence) {
    return [`${label}: not enough evidence. ${detail} (the minimum is ${spec.min_scored_floor} passages), so it has no score.`];
  }
  if (a.thin) return [`${label}: thin evidence. ${detail} (the minimum is ${spec.min_scored} passages).`];
  return [];
}

/**
 * Hide the axes of a stored direct block that fall below the passage floor. The
 * twin of `_apply_floor` in fourfold/scoring/direct.py; reading twice changes
 * nothing more.
 */
export function applyDirectFloor(test: DirectTestResult): DirectTestResult {
  const floor = data.direct.min_scored_floor;
  const axes: Record<string, DirectAxis> = { ...test.axes };
  let reasons = [...test.reasons];
  let changed = false;
  for (const [axis, a] of Object.entries(test.axes)) {
    if (a.not_enough_evidence || a.n_scored >= floor) continue;
    reasons = reasons.filter((r) => !r.startsWith(`${test.name}, ${axis} axis: thin evidence`));
    reasons.push(...directReason(test.name, axis, { ...a, not_enough_evidence: true }));
    axes[axis] = { ...a, not_enough_evidence: true, low_confidence: true };
    changed = true;
  }
  return changed ? { ...test, axes, reasons, low_confidence: true } : test;
}

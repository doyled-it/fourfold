// Aggregate per-run scores into the result of one test, and build the schema 2
// result object. Port of _aggregate, _item_se and DocumentResult.to_dict in
// fourfold/scoring/run.py. The field names are the result file's, so the
// types use snake_case.
import type { Judgement, ScoreResult } from "./core";
import { answerIds, answerWeights, basisIds, data } from "./data";
import type { DirectBlock } from "./direct";

export const SCHEMA_VERSION = 2; // what the page writes when there is no methods block
export const DIRECT_SCHEMA_VERSION = 3; // what it writes when there is one
export const READABLE_SCHEMAS: readonly number[] = [2, 3]; // what the page reads
export const MIN_RUNS_FOR_SPREAD = 3;

/** What one run of one test produced. */
export interface RunOutcome {
  judgements: ReadonlyMap<number, Judgement>;
  /** Verbatim quotes of the verified stated or implied items, by proposition id. */
  quotes: ReadonlyMap<number, string>;
  /** Items demoted to not_addressed by the quote check in this run. */
  unverified: number;
  score: ScoreResult;
}

export interface AxisResult {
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
}

export interface PropositionResult {
  id: number;
  text: string;
  counts: Record<string, number>;
  basis_counts: Record<string, number>;
  guessed: Record<string, number>;
  modal: string | null;
  quote: string | null;
}

export interface TestResult {
  name: string;
  low_confidence: boolean;
  reasons: string[];
  quotes_unverified: number;
  axes: Record<string, AxisResult>;
  propositions: PropositionResult[];
}

export interface ResultDict {
  schema: number;
  source: string | null;
  model: string | null;
  runs: number;
  seed: number;
  tests: Record<string, TestResult>;
  /** Schema 3 only: the other methods' results. */
  methods?: { direct?: DirectBlock };
}

function mean(values: readonly number[]): number {
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

/** Sample standard deviation (n - 1). Needs at least two values. */
function stdev(values: readonly number[]): number {
  const m = mean(values);
  let sum = 0;
  for (const v of values) sum += (v - m) ** 2;
  return Math.sqrt(sum / (values.length - 1));
}

/**
 * Format like Python's `f"{x:.{digits}f}"`: the exact binary value is rounded,
 * and an exact tie goes to the even digit (JavaScript's toFixed rounds it up).
 */
export function formatFixed(x: number, digits: number): string {
  const exact = x.toFixed(100);
  const dot = exact.indexOf(".");
  const rest = exact.slice(dot + 1 + digits);
  if (!/^50*$/.test(rest)) return x.toFixed(digits);
  const cut = exact.slice(0, dot + 1 + digits).replace(/\.$/, "");
  const last = Number(cut.charAt(cut.length - 1));
  return last % 2 === 0 ? cut : x.toFixed(digits);
}

/** Python's `:g` for the short limits in the data file (2.0 becomes "2"). */
function formatG(x: number): string {
  return String(Number(x.toPrecision(6)));
}

function percent(x: number): string {
  return `${formatFixed(x * 100, 0)}%`;
}

/** The reason for an axis that has some evidence but less than the floor. */
export function notEnoughEvidence(label: string, share: number): string {
  return (
    `${label}: not enough evidence. Only ${percent(share)} of the propositions have a ` +
    `stated or implied basis (the minimum is ${percent(data.confidence.min_evidence_floor)}), ` +
    "so it has no score."
  );
}

/**
 * Standard error of the evidence items' values on an axis, one run. Values are
 * axis weight times answer weight. null when the run has no evidence on the
 * axis, 1 when it has exactly one item.
 */
export function itemSe(test: string, axis: string, run: Pick<RunOutcome, "judgements">): number | null {
  const spec = data.tests[test];
  if (spec === undefined) throw new Error(`unknown test '${test}'`);
  const values: number[] = [];
  for (const p of spec.propositions) {
    const weight = p.weights[axis] ?? 0;
    const j = run.judgements.get(p.id);
    if (weight && j !== undefined && j.basis !== "not_addressed" && j.answer !== null) {
      values.push(weight * (answerWeights[j.answer] ?? 0));
    }
  }
  if (values.length === 0) return null;
  if (values.length === 1) return 1;
  return stdev(values) / Math.sqrt(values.length);
}

function zeros(ids: readonly string[]): Record<string, number> {
  return Object.fromEntries(ids.map((id) => [id, 0]));
}

function bump(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1;
}

/** Aggregate the runs of one test into its result. */
export function aggregate(test: string, runs: readonly RunOutcome[]): TestResult {
  const spec = data.tests[test];
  if (spec === undefined) throw new Error(`unknown test '${test}'`);
  const conf = data.confidence;
  const scale = data.formula.axis_scale;
  const reasons: string[] = [];
  const axes: Record<string, AxisResult> = {};

  for (const axis of spec.axes) {
    const perRun = runs.map((r) => r.score.axes[axis]?.score ?? null);
    const scored = perRun.filter((v): v is number => v !== null);
    const axisMean = scored.length ? mean(scored) : null;
    const spread = scored.length > 1 ? stdev(scored) : null;
    const share = mean(
      runs.map((r) => {
        const a = r.score.axes[axis];
        return a ? a.evidence / a.total : 0;
      }),
    );
    const thin = share < conf.min_evidence_share;
    const hidden = axisMean === null || share < conf.min_evidence_floor;
    let range: [number, number] | null = null;
    if (axisMean !== null) {
      const ses = runs.map((r) => itemSe(test, axis, r)).filter((v): v is number => v !== null);
      const seItems = mean(ses);
      const sdRuns = spread ?? 0;
      const half = conf.range_z * Math.sqrt((scale * seItems) ** 2 + sdRuns ** 2 / scored.length);
      range = [Math.max(-scale, axisMean - half), Math.min(scale, axisMean + half)];
    }
    const label = `${spec.name}, ${axis} axis`;
    const flags: string[] = [];
    if (axisMean === null) {
      flags.push(
        `${label}: not enough evidence. The text gives no stated or implied ` +
          "basis for any proposition on this axis, so it has no score.",
      );
    } else if (hidden) {
      flags.push(notEnoughEvidence(label, share));
    }
    if (thin && !hidden) {
      flags.push(
        `${label}: thin evidence. Only ${percent(share)} of the propositions have a ` +
          `stated or implied basis (the minimum is ${percent(conf.min_evidence_share)}).`,
      );
    }
    if (spread !== null && spread > conf.max_spread) {
      flags.push(`${label}: the runs disagree (spread ${formatFixed(spread, 1)}, limit ${formatG(conf.max_spread)}).`);
    }
    reasons.push(...flags);
    axes[axis] = {
      mean: axisMean,
      spread,
      min: scored.length ? Math.min(...scored) : null,
      max: scored.length ? Math.max(...scored) : null,
      per_run: perRun,
      evidence_share: share,
      range,
      thin,
      low_confidence: flags.length > 0,
      not_enough_evidence: hidden,
    };
  }

  let low = Object.values(axes).some((a) => a.low_confidence);
  if (runs.length < MIN_RUNS_FOR_SPREAD) {
    low = true;
    const count = runs.length;
    reasons.push(
      `Only ${count} run${count !== 1 ? "s" : ""}: ` +
        `use at least ${MIN_RUNS_FOR_SPREAD} to measure how stable the result is.`,
    );
  }

  const propositions: PropositionResult[] = spec.propositions.map((p) => {
    const counts = zeros(answerIds);
    const guessed = zeros(answerIds);
    const basisCounts = zeros(basisIds);
    const firstQuote = new Map<string, string>();
    for (const r of runs) {
      const j = r.judgements.get(p.id);
      if (j === undefined) continue;
      bump(basisCounts, j.basis);
      if (j.basis === "not_addressed") {
        if (j.answer !== null) bump(guessed, j.answer);
      } else if (j.answer !== null) {
        bump(counts, j.answer);
        if (!firstQuote.has(j.answer)) firstQuote.set(j.answer, r.quotes.get(p.id) ?? "");
      }
    }
    let best = answerIds[0] as string;
    for (const id of answerIds) {
      if ((counts[id] ?? 0) > (counts[best] ?? 0)) best = id; // first wins ties
    }
    const modal = (counts[best] ?? 0) > 0 ? best : null;
    return {
      id: p.id,
      text: p.text,
      counts,
      basis_counts: basisCounts,
      guessed,
      modal,
      quote: modal === null ? null : (firstQuote.get(modal) ?? null),
    };
  });

  return {
    name: spec.name,
    low_confidence: low,
    reasons,
    quotes_unverified: runs.reduce((n, r) => n + r.unverified, 0),
    axes,
    propositions,
  };
}

/** The schema 2 result object, with the key order of DocumentResult.to_dict. */
export function toResultDict(
  meta: { source: string | null; model: string | null; runs: number; seed: number },
  tests: Record<string, TestResult>,
): ResultDict {
  const out: Record<string, TestResult> = {};
  for (const [key, t] of Object.entries(tests)) {
    out[key] = {
      name: t.name,
      low_confidence: t.low_confidence,
      reasons: [...t.reasons],
      quotes_unverified: t.quotes_unverified,
      axes: Object.fromEntries(
        Object.entries(t.axes).map(([axis, a]) => [
          axis,
          {
            mean: a.mean,
            spread: a.spread,
            min: a.min,
            max: a.max,
            per_run: [...a.per_run],
            evidence_share: a.evidence_share,
            range: a.range === null ? null : [a.range[0], a.range[1]],
            thin: a.thin,
            low_confidence: a.low_confidence,
            not_enough_evidence: a.not_enough_evidence,
          },
        ]),
      ),
      propositions: t.propositions.map((p) => ({
        id: p.id,
        text: p.text,
        counts: { ...p.counts },
        basis_counts: { ...p.basis_counts },
        guessed: { ...p.guessed },
        modal: p.modal,
        quote: p.quote,
      })),
    };
  }
  return {
    schema: SCHEMA_VERSION,
    source: meta.source,
    model: meta.model,
    runs: meta.runs,
    seed: meta.seed,
    tests: out,
  };
}

/**
 * Hide the axes of a stored result that fall below the evidence floor. The twin
 * of `_apply_floor` in fourfold/scoring/run.py: an old file is read under
 * today's floor, the numbers stay, and reading twice changes nothing more.
 */
export function applyFloor(test: TestResult): TestResult {
  const floor = data.confidence.min_evidence_floor;
  const axes: Record<string, AxisResult> = { ...test.axes };
  let reasons = [...test.reasons];
  let changed = false;
  for (const [axis, a] of Object.entries(test.axes)) {
    if (a.not_enough_evidence || a.evidence_share >= floor) continue;
    const label = `${test.name}, ${axis} axis`;
    reasons = reasons.filter((r) => !r.startsWith(`${label}: thin evidence`));
    reasons.push(notEnoughEvidence(label, a.evidence_share));
    axes[axis] = { ...a, not_enough_evidence: true, low_confidence: true };
    changed = true;
  }
  return changed ? { ...test, axes, reasons, low_confidence: true } : test;
}

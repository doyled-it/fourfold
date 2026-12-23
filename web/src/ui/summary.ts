// Plain-text summaries of a test result. The plot's aria-label, the line under
// the heading and the tests all use these, so they cannot drift apart.
import type { AxisResult, TestResult } from "../scoring/aggregate";
import { data } from "../scoring/data";
import { hasPoint } from "../scoring/point";

/** One decimal, with a plain hyphen for minus and no negative zero. */
export function formatScore(value: number): string {
  const s = value.toFixed(1);
  return s === "-0.0" ? "0.0" : s;
}

export function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** What the text summaries need of an axis. Questionnaire and direct axes both have it. */
export interface AxisLike {
  mean: number | null;
  range: readonly number[] | null;
  not_enough_evidence: boolean;
}

export function rangeText(axis: AxisLike): string {
  if (axis.range === null) return "";
  return `${formatScore(axis.range[0] ?? 0)} to ${formatScore(axis.range[1] ?? 0)}`;
}

/** "Economic -3.2 (range -5.1 to -1.3), social 4.1" built from the data. */
export function summarize(test: { axes: Record<string, AxisLike> }): string {
  const parts = Object.entries(test.axes).map(([name, axis], i) => {
    const label = i === 0 ? capitalise(name) : name;
    if (!hasPoint(axis) || axis.mean === null) return `${label}: not enough evidence`;
    const range = rangeText(axis);
    return range === "" ? `${label} ${formatScore(axis.mean)}` : `${label} ${formatScore(axis.mean)} (range ${range})`;
  });
  return parts.join(", ");
}

/** The status column of the axis table. */
export function axisStatus(axis: AxisResult): string {
  if (axis.not_enough_evidence || axis.mean === null) return "Not enough evidence";
  const disagree = axis.spread !== null && axis.spread > data.confidence.max_spread;
  if (axis.thin && disagree) return "Thin evidence, runs disagree";
  if (axis.thin) return "Thin evidence";
  if (disagree) return "Runs disagree";
  return "Enough evidence";
}

export function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

/** "Thin evidence on the social axis (26%)." for the axes that have a value but little evidence behind it, or null. */
export function thinSentence(test: TestResult): string | null {
  const thin = Object.entries(test.axes).filter(([, a]) => a.thin && hasPoint(a));
  if (thin.length === 0) return null;
  const names = thin.map(([name]) => name).join(" and ");
  const shares = thin.map(([, a]) => percent(a.evidence_share)).join(" and ");
  return `Thin evidence on the ${names} ${thin.length === 1 ? "axis" : "axes"} (${shares}).`;
}

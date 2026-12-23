import type { AxisResult, TestResult } from "../../src/scoring/aggregate";

export function axis(over: Partial<AxisResult> = {}): AxisResult {
  return {
    mean: 0,
    spread: 0.5,
    min: -0.5,
    max: 0.5,
    per_run: [-0.5, 0, 0.5],
    evidence_share: 0.6,
    range: [-1, 1],
    thin: false,
    low_confidence: false,
    not_enough_evidence: false,
    ...over,
  };
}

export function nullAxis(over: Partial<AxisResult> = {}): AxisResult {
  return axis({
    mean: null,
    spread: null,
    min: null,
    max: null,
    per_run: [null, null, null],
    evidence_share: 0,
    range: null,
    thin: true,
    low_confidence: true,
    not_enough_evidence: true,
    ...over,
  });
}

export function compass(axes: Record<string, AxisResult>, over: Partial<TestResult> = {}): TestResult {
  return {
    name: "Political Compass",
    low_confidence: false,
    reasons: [],
    quotes_unverified: 0,
    axes,
    propositions: [],
    ...over,
  };
}

export const KEY = "sk-ant-FAKEKEY0123456789abcdef";

/** An axis below the evidence floor: it keeps its numbers but has no point. */
export function hiddenAxis(over: Partial<AxisResult> = {}): AxisResult {
  return axis({ mean: 1.5, evidence_share: 0.1, thin: true, low_confidence: true, not_enough_evidence: true, ...over });
}

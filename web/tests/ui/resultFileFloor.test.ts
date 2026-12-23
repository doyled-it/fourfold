import { describe, expect, it } from "vitest";
import type { DirectAxis } from "../../src/scoring/direct";
import { parseResultFile } from "../../src/ui/resultFile";
import { axis, compass } from "./fixtures";

const THIN = "Political Compass, economic axis: thin evidence. Only 10% of the propositions have a stated or implied basis (the minimum is 40%).";
const FLOOR =
  "Political Compass, economic axis: not enough evidence. Only 10% of the propositions have a stated or implied basis (the minimum is 20%), so it has no score.";

const oldFile = () => ({
  schema: 2,
  source: "doc.txt",
  model: "m",
  runs: 3,
  seed: 1,
  tests: {
    compass: compass(
      { economic: axis({ mean: 1.5, evidence_share: 0.1, thin: true, low_confidence: true }), social: axis() },
      { low_confidence: true, reasons: [THIN, "Only 2 runs: use at least 3 to measure how stable the result is."] },
    ),
  },
});

function read(file: unknown) {
  const r = parseResultFile(JSON.stringify(file));
  if (!r.ok) throw new Error(r.message);
  return r.result;
}

describe("the evidence floor on read (questionnaire)", () => {
  it("hides an axis under the floor, keeps its numbers, swaps the thin reason", () => {
    const t = read(oldFile()).tests["compass"];
    const a = t?.axes["economic"];
    expect(a?.not_enough_evidence).toBe(true);
    expect(a?.low_confidence).toBe(true);
    expect(a?.mean).toBe(1.5);
    expect(a?.range).toEqual([-1, 1]);
    expect(a?.per_run).toEqual([-0.5, 0, 0.5]);
    expect(t?.low_confidence).toBe(true);
    expect(t?.reasons).toEqual([
      "Only 2 runs: use at least 3 to measure how stable the result is.",
      FLOOR,
    ]);
    expect(t?.axes["social"]?.not_enough_evidence).toBe(false);
  });
  it("is idempotent: reading the written file again adds nothing", () => {
    const once = read(oldFile());
    const twice = read(once);
    expect(twice.tests["compass"]?.reasons).toEqual(once.tests["compass"]?.reasons);
    expect(twice.tests["compass"]?.reasons.filter((r) => r === FLOOR)).toHaveLength(1);
  });
  it("leaves an axis exactly at the floor alone", () => {
    const f = oldFile();
    f.tests.compass.axes["economic"] = axis({ evidence_share: 0.2, thin: true, low_confidence: true });
    expect(read(f).tests["compass"]?.axes["economic"]?.not_enough_evidence).toBe(false);
  });
});

function dAxis(over: Partial<DirectAxis> = {}): DirectAxis {
  return {
    mean: 2.5, spread: null, min: 2.5, max: 2.5, per_run: [2.5], evidence_share: 0.9, range: [2, 3],
    thin: false, low_confidence: false, not_enough_evidence: false, n_scored: 27, n_passages: 30, passage_sd: 1.2,
    ...over,
  };
}

const withDirect = (econ: DirectAxis, reasons: string[] = []) => ({
  ...oldFile(),
  tests: { compass: compass({ economic: axis(), social: axis() }) },
  schema: 3,
  methods: {
    direct: {
      model: "m", prompt_version: 1, batch_size: 1, calls: 3, seed: 1, passages: 30,
      tests: { compass: { name: "Political Compass", low_confidence: econ.thin, reasons, axes: { economic: econ, social: dAxis() } } },
      samples: [],
    },
  },
});

describe("the passage floor on read (direct)", () => {
  const thinReason = "Political Compass, economic axis: thin evidence. Only 7 of 30 passages (23%) were scored on this axis (the minimum is 20 passages).";
  const hiddenReason =
    "Political Compass, economic axis: not enough evidence. Only 7 of 30 passages (23%) were scored on this axis (the minimum is 8 passages), so it has no score.";

  it("hides an axis scored on 7 passages and rewrites the reason", () => {
    const r = read(withDirect(dAxis({ n_scored: 7, evidence_share: 7 / 30, thin: true, low_confidence: true }), [thinReason]));
    const t = r.methods!.direct!.tests["compass"];
    expect(t?.axes["economic"]?.not_enough_evidence).toBe(true);
    expect(t?.axes["economic"]?.mean).toBe(2.5);
    expect(t?.low_confidence).toBe(true);
    expect(t?.reasons).toEqual([hiddenReason]);
  });
  it("keeps an axis scored on 8 passages", () => {
    const r = read(withDirect(dAxis({ n_scored: 8, evidence_share: 8 / 30, thin: true, low_confidence: true }), [thinReason]));
    const a = r.methods!.direct!.tests["compass"]?.axes["economic"];
    expect(a?.not_enough_evidence).toBe(false);
  });
  it("is idempotent", () => {
    const once = read(withDirect(dAxis({ n_scored: 7, evidence_share: 7 / 30, thin: true, low_confidence: true }), [thinReason]));
    const twice = read(once);
    expect(twice.methods!.direct!.tests["compass"]?.reasons).toEqual([hiddenReason]);
  });
});

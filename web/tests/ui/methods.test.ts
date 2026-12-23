import { describe, expect, it } from "vitest";
import golden from "../../../fourfold/data/golden-direct.json";
import type { ResultDict } from "../../src/scoring/aggregate";
import { SAME_MODEL_NOTE } from "../../src/scoring/agreement";
import { agreementFor } from "../../src/ui/methods";
import { maoResult } from "./methodsFixture";

type DAxes = Record<string, Record<string, unknown>>;
function withDirect(r: ResultDict, key: string, axes: DAxes): ResultDict {
  const copy = structuredClone(r);
  const t = copy.methods?.direct?.tests[key];
  if (!t) throw new Error("no direct test");
  for (const [name, over] of Object.entries(axes)) Object.assign(t.axes[name] as object, over);
  return copy;
}
function withQuestionnaire(r: ResultDict, key: string, axes: DAxes): ResultDict {
  const copy = structuredClone(r);
  for (const [name, over] of Object.entries(axes)) Object.assign(copy.tests[key]?.axes[name] as object, over);
  return copy;
}

describe("agreementFor", () => {
  it("is null when there is no direct block, or the test is not in it", () => {
    const r = maoResult();
    const plain: ResultDict = { ...r, schema: 2 };
    delete plain.methods;
    expect(agreementFor(plain, "compass")).toBeNull();
    expect(agreementFor(r, "nope")).toBeNull();
  });

  it("gives mixed and agree for Mao, with the quadrant sentence and the same-model note", () => {
    const a = agreementFor(maoResult(), "compass");
    expect(a?.axes).toEqual({ economic: "mixed", social: "agree" });
    expect(a?.quadrant).toBe("authoritarian left");
    expect(a?.sentence).toBe("Both methods place this text in the authoritarian left quadrant.");
    expect(a?.note).toBe(SAME_MODEL_NOTE);
  });

  it("covers every axis of the questionnaire test, progressive included", () => {
    expect(Object.keys(agreementFor(maoResult(), "sapply")?.axes ?? {})).toEqual(["economic", "social", "progressive"]);
  });

  it("is disagree for opposite sides with ranges apart, and names two quadrants", () => {
    const r = withDirect(maoResult(), "compass", { economic: { mean: 4, range: [3, 5] } });
    const a = agreementFor(r, "compass");
    expect(a?.axes["economic"]).toBe("disagree");
    expect(a?.quadrant).toBeNull();
    expect(a?.sentence).toBe(
      "The methods place this text in different quadrants: the questionnaire says authoritarian left, direct placement says authoritarian right.",
    );
  });

  it("is not compared, with no quadrant, when a method has no score on an axis", () => {
    const r = withDirect(maoResult(), "compass", { social: { mean: null, range: null, not_enough_evidence: true } });
    const a = agreementFor(r, "compass");
    expect(a?.axes["social"]).toBe("not_compared");
    expect(a?.quadrant).toBeNull();
    expect(a?.sentence).toContain("cannot be compared");
  });

  it("is not compared when an axis is missing from the direct test altogether", () => {
    const r = maoResult();
    delete r.methods?.direct?.tests["compass"]?.axes["social"];
    expect(agreementFor(r, "compass")?.axes["social"]).toBe("not_compared");
  });

  it("treats exactly zero as mixed and gives no quadrant", () => {
    const r = withQuestionnaire(maoResult(), "compass", { economic: { mean: 0, range: [-1, 1] } });
    const a = agreementFor(r, "compass");
    expect(a?.axes["economic"]).toBe("mixed");
    expect(a?.quadrant).toBeNull();
  });

  describe("golden-direct agreement cases", () => {
    const cases = (golden as unknown as { agreement: { name: string; a: number | null; a_range: number[] | null; b: number | null; b_range: number[] | null; expected: string }[] }).agreement;
    for (const c of cases) {
      it(c.name, () => {
        const q = c.a === null ? { mean: null, range: null, not_enough_evidence: true } : { mean: c.a, range: c.a_range };
        const d = c.b === null ? { mean: null, range: null, not_enough_evidence: true } : { mean: c.b, range: c.b_range };
        let r = withQuestionnaire(maoResult(), "compass", { economic: q });
        r = withDirect(r, "compass", { economic: d });
        expect(agreementFor(r, "compass")?.axes["economic"]).toBe(c.expected);
      });
    }
  });
});

import { describe, expect, it } from "vitest";
import golden from "../../fourfold/data/golden.json";
import { scoreAnswers, type Judgement } from "../src/scoring/core";

interface GoldenAxis {
  score: number | null;
  evidence: number;
  stated: number;
  implied: number;
  guessed: number;
}
interface GoldenCase {
  name: string;
  test: string;
  answers: Record<string, { basis: string; answer: string | null }>;
  expected: Record<string, GoldenAxis>;
}

const cases = golden as unknown as GoldenCase[];

describe("golden cases", () => {
  it("has the 41 recorded cases", () => {
    expect(cases.length).toBe(41);
  });

  for (const c of cases) {
    it(c.name, () => {
      const answers = new Map<number, Judgement>();
      for (const [id, j] of Object.entries(c.answers)) {
        answers.set(Number(id), { basis: j.basis, answer: j.answer });
      }
      const result = scoreAnswers(c.test, answers);
      expect(Object.keys(result.axes)).toEqual(Object.keys(c.expected));
      for (const [axis, want] of Object.entries(c.expected)) {
        const got = result.axes[axis];
        expect(got, axis).toBeDefined();
        if (want.score === null) {
          expect(got?.score, `${axis} score`).toBeNull();
        } else {
          expect(got?.score, `${axis} score`).not.toBeNull();
          expect(Math.abs((got?.score ?? NaN) - want.score)).toBeLessThanOrEqual(1e-9);
        }
        expect(got?.evidence).toBe(want.evidence);
        expect(got?.stated).toBe(want.stated);
        expect(got?.implied).toBe(want.implied);
        expect(got?.guessed).toBe(want.guessed);
      }
    });
  }
});

describe("scoreAnswers validation", () => {
  it("rejects an unknown test", () => {
    expect(() => scoreAnswers("nope", new Map())).toThrow(/unknown test/);
  });
  it("rejects an unknown proposition id", () => {
    expect(() =>
      scoreAnswers("compass", new Map([[9999, { basis: "stated", answer: "agree" }]])),
    ).toThrow(/unknown proposition id 9999/);
  });
  it("rejects an unknown basis", () => {
    expect(() =>
      scoreAnswers("compass", new Map([[0, { basis: "sure", answer: "agree" }]])),
    ).toThrow(/unknown basis/);
  });
  it("rejects an unknown answer", () => {
    expect(() =>
      scoreAnswers("compass", new Map([[0, { basis: "stated", answer: "maybe" }]])),
    ).toThrow(/unknown answer/);
  });
  it("rejects a stated or implied item without an answer", () => {
    expect(() =>
      scoreAnswers("compass", new Map([[0, { basis: "implied", answer: null }]])),
    ).toThrow(/needs an answer/);
  });
  it("accepts not_addressed without an answer and scores null", () => {
    const r = scoreAnswers("compass", new Map([[0, { basis: "not_addressed", answer: null }]]));
    expect(r.axes["economic"]?.score).toBeNull();
    expect(r.axes["economic"]?.guessed).toBeGreaterThan(0);
  });
});

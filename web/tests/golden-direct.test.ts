import { describe, expect, it } from "vitest";
import golden from "../../fourfold/data/golden-direct.json";
import { axisAgreement, quadrantName, quadrantSentence } from "../src/scoring/agreement";
import { data } from "../src/scoring/data";
import { aggregateDirectAxis } from "../src/scoring/direct";
import { splitPassages } from "../src/scoring/sentences";

interface Expected {
  mean: number | null;
  range: number[] | null;
  passage_sd: number | null;
  n_scored: number;
  n_passages: number;
  evidence_share: number;
  thin: boolean;
  low_confidence: boolean;
  not_enough_evidence: boolean;
}
const g = golden as unknown as {
  data_version: number;
  splitter: { name: string; text: string; passages: string[] }[];
  aggregate: { name: string; sign: number; scores: (number | null)[]; expected: Expected }[];
  agreement: {
    name: string;
    a: number | null;
    a_range: number[] | null;
    b: number | null;
    b_range: number[] | null;
    min_gap: number;
    expected: string;
  }[];
};

const close = (got: number | null, want: number | null) => {
  if (want === null) expect(got).toBeNull();
  else expect(Math.abs((got ?? NaN) - want)).toBeLessThanOrEqual(1e-9);
};

describe("golden-direct", () => {
  it("matches the data version", () => {
    expect(g.data_version).toBe(data.version);
  });

  for (const c of g.splitter) {
    it(`splits: ${c.name}`, () => {
      expect(splitPassages(c.text, data.direct.splitter)).toEqual(c.passages);
    });
  }

  for (const c of g.aggregate) {
    it(`aggregates: ${c.name}`, () => {
      const got = aggregateDirectAxis(c.scores, c.sign);
      const want = c.expected;
      expect(got.n_scored).toBe(want.n_scored);
      expect(got.n_passages).toBe(want.n_passages);
      expect(got.thin).toBe(want.thin);
      expect(got.low_confidence).toBe(want.low_confidence);
      expect(got.not_enough_evidence).toBe(want.not_enough_evidence);
      close(got.mean, want.mean);
      close(got.passage_sd, want.passage_sd);
      close(got.evidence_share, want.evidence_share);
      if (want.range === null) expect(got.range).toBeNull();
      else {
        close(got.range?.[0] ?? null, want.range[0] ?? null);
        close(got.range?.[1] ?? null, want.range[1] ?? null);
      }
    });
  }

  it("covers every agreement state", () => {
    const seen = new Set(g.agreement.map((c) => c.expected));
    for (const state of ["agree", "mixed", "disagree", "not_compared"]) expect(seen, state).toContain(state);
  });

  for (const c of g.agreement) {
    it(`agreement: ${c.name}`, () => {
      expect(axisAgreement(c.a, c.a_range, c.b, c.b_range, c.min_gap)).toBe(c.expected);
    });
  }
});

describe("quadrants", () => {
  it("names the four quadrants and refuses a missing or zero score", () => {
    expect(quadrantName(3, 2)).toBe("authoritarian right");
    expect(quadrantName(-3, 2)).toBe("authoritarian left");
    expect(quadrantName(3, -2)).toBe("libertarian right");
    expect(quadrantName(-3, -2)).toBe("libertarian left");
    expect(quadrantName(null, 1)).toBeNull();
    expect(quadrantName(0, 1)).toBeNull();
  });
  it("words the comparison like the Python side", () => {
    expect(quadrantSentence("authoritarian right", "authoritarian right")).toBe(
      "Both methods place this text in the authoritarian right quadrant.",
    );
    expect(quadrantSentence("authoritarian right", "libertarian left")).toBe(
      "The methods place this text in different quadrants: the questionnaire says authoritarian right, direct placement says libertarian left.",
    );
    expect(quadrantSentence(null, "libertarian left")).toContain("cannot be compared");
  });
});

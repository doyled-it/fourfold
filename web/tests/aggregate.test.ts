import { describe, expect, it } from "vitest";
import fixture from "./fixtures/aggregate_fixture.json";
import { scoreAnswers, type Judgement } from "../src/scoring/core";
import { aggregate, formatFixed, itemSe, toResultDict, type RunOutcome } from "../src/scoring/aggregate";

interface FixtureScenario {
  name: string;
  test: string;
  runs: {
    unverified: number;
    judgements: Record<string, { basis: string; answer: string | null; quote: string | null }>;
  }[];
  expected: unknown;
}

const scenarios = fixture as unknown as FixtureScenario[];

function toRuns(s: FixtureScenario): RunOutcome[] {
  return s.runs.map((r) => {
    const judgements = new Map<number, Judgement>();
    const quotes = new Map<number, string>();
    for (const [id, j] of Object.entries(r.judgements)) {
      judgements.set(Number(id), { basis: j.basis, answer: j.answer });
      if (j.quote !== null) quotes.set(Number(id), j.quote);
    }
    return { judgements, quotes, unverified: r.unverified, score: scoreAnswers(s.test, judgements) };
  });
}

/** Deep compare: floats within 1e-9, everything else exactly equal. */
function compare(path: string, got: unknown, want: unknown, errors: string[]): void {
  if (typeof want === "number") {
    if (typeof got !== "number" || !(Math.abs(got - want) <= 1e-9)) {
      errors.push(`${path}: got ${String(got)}, want ${want}`);
    }
  } else if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length !== want.length) {
      errors.push(`${path}: array length differs`);
      return;
    }
    want.forEach((w, i) => compare(`${path}[${i}]`, got[i], w, errors));
  } else if (want !== null && typeof want === "object") {
    if (got === null || typeof got !== "object") {
      errors.push(`${path}: got ${String(got)}, want an object`);
      return;
    }
    expect(Object.keys(got), `${path} keys`).toEqual(Object.keys(want));
    for (const [k, w] of Object.entries(want)) {
      compare(`${path}.${k}`, (got as Record<string, unknown>)[k], w, errors);
    }
  } else if (got !== want) {
    errors.push(`${path}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
}

describe("aggregate against the Python implementation", () => {
  it("has the fixture scenarios", () => {
    expect(scenarios.length).toBeGreaterThanOrEqual(8);
  });

  for (const s of scenarios) {
    it(s.name, () => {
      const got = aggregate(s.test, toRuns(s));
      const errors: string[] = [];
      compare("test", got, s.expected, errors);
      expect(errors).toEqual([]);
    });
  }
});

describe("itemSe", () => {
  const judge = (entries: [number, string, string | null][]): RunOutcome => {
    const judgements = new Map(entries.map(([id, basis, answer]) => [id, { basis, answer }]));
    return { judgements, quotes: new Map(), unverified: 0, score: scoreAnswers("compass", judgements) };
  };

  it("is null with no evidence and 1 with one item", () => {
    expect(itemSe("compass", "economic", judge([]))).toBeNull();
    expect(itemSe("compass", "economic", judge([[0, "stated", "agree"]]))).toBe(1);
    expect(itemSe("compass", "economic", judge([[0, "not_addressed", "agree"]]))).toBeNull();
  });
});

describe("result dict", () => {
  it("has the schema 2 keys in the Python order", () => {
    const s = scenarios[0] as FixtureScenario;
    const t = aggregate(s.test, toRuns(s));
    const dict = toResultDict({ source: "a.txt", model: "m", runs: 3, seed: 5 }, { [s.test]: t });
    expect(Object.keys(dict)).toEqual(["schema", "source", "model", "runs", "seed", "tests"]);
    expect(dict.schema).toBe(2);
    const test = dict.tests[s.test];
    expect(Object.keys(test ?? {})).toEqual([
      "name",
      "low_confidence",
      "reasons",
      "quotes_unverified",
      "axes",
      "propositions",
    ]);
    expect(Object.keys(test?.axes["economic"] ?? {})).toEqual([
      "mean",
      "spread",
      "min",
      "max",
      "per_run",
      "evidence_share",
      "range",
      "thin",
      "low_confidence",
      "not_enough_evidence",
    ]);
    expect(Object.keys(test?.propositions[0] ?? {})).toEqual([
      "id",
      "text",
      "counts",
      "basis_counts",
      "guessed",
      "modal",
      "quote",
    ]);
    expect(JSON.parse(JSON.stringify(dict))).toEqual(dict);
  });
});

describe("formatFixed", () => {
  it("rounds exact ties half to even like Python, and others as toFixed", () => {
    expect(formatFixed(12.5, 0)).toBe("12");
    expect(formatFixed(13.5, 0)).toBe("14");
    expect(formatFixed(2.25, 1)).toBe("2.2");
    expect(formatFixed(2.75, 1)).toBe("2.8");
    expect(formatFixed(0.15, 1)).toBe("0.1"); // 0.15 is below the tie in binary
    expect(formatFixed(3.27, 1)).toBe("3.3");
    expect(formatFixed(40, 0)).toBe("40");
  });
});

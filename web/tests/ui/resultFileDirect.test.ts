import { describe, expect, it } from "vitest";
import type { DirectAxis, DirectBlock } from "../../src/scoring/direct";
import { parseResultFile, serialiseResult } from "../../src/ui/resultFile";
import { axis, compass } from "./fixtures";

function dAxis(over: Partial<DirectAxis> = {}): DirectAxis {
  return {
    mean: 2.5,
    spread: null,
    min: 2.5,
    max: 2.5,
    per_run: [2.5],
    evidence_share: 0.9,
    range: [2, 3],
    thin: false,
    low_confidence: false,
    not_enough_evidence: false,
    n_scored: 27,
    n_passages: 30,
    passage_sd: 1.2,
    ...over,
  };
}

function direct(over: Partial<DirectBlock> = {}): DirectBlock {
  return {
    model: "anthropic / claude-sonnet-5-5",
    prompt_version: 1,
    batch_size: 1,
    calls: 90,
    seed: 7,
    passages: 30,
    tests: {
      compass: {
        name: "Political Compass",
        low_confidence: false,
        reasons: [],
        axes: { economic: dAxis(), social: dAxis({ mean: -1 }) },
      },
    },
    samples: [{ prompt: "economic", id: 3, text: "A sentence about taxes.", score: 71 }],
    ...over,
  };
}

const base = () => ({
  schema: 2,
  source: "doc.txt",
  model: "anthropic / claude-sonnet-5-5",
  runs: 3,
  seed: 1,
  tests: { compass: compass({ economic: axis(), social: axis() }) },
});
const withDirect = (d: unknown = direct()) => ({ ...base(), schema: 3, methods: { direct: d } });
const parse = (v: unknown) => parseResultFile(JSON.stringify(v));

describe("parseResultFile reads a direct block", () => {
  it("returns a valid block on the result, as schema 3", () => {
    const r = parse(withDirect());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.schema).toBe(3);
    expect(r.result.methods?.direct).toEqual(direct());
  });

  it("keeps a schema 3 file without a methods block as schema 2", () => {
    const r = parse({ ...base(), schema: 3 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.result.schema).toBe(2);
      expect("methods" in r.result).toBe(false);
    }
  });

  it("ignores methods keys other than direct", () => {
    const r = parse({ ...withDirect(), methods: { direct: direct(), other: { a: 1 } } });
    expect(r.ok).toBe(true);
    if (r.ok) expect(Object.keys(r.result.methods ?? {})).toEqual(["direct"]);
  });

  it("ignores a methods block in a schema 2 file", () => {
    const r = parse({ ...base(), methods: { direct: direct() } });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.methods).toBeUndefined();
  });

  it("accepts a test or axis that the questionnaire lacks, and the reverse", () => {
    const block = direct({
      tests: {
        sapply: { name: "SapplyValues", low_confidence: false, reasons: [], axes: { progressive: dAxis() } },
      },
    });
    const r = parse(withDirect(block));
    expect(r.ok).toBe(true);
  });

  it("accepts a not-enough-evidence axis with null mean and range", () => {
    const empty = dAxis({
      mean: null, min: null, max: null, per_run: [null], range: null, passage_sd: null,
      n_scored: 0, thin: true, low_confidence: true, not_enough_evidence: true, evidence_share: 0,
    });
    const block = direct({ tests: { compass: { name: "Political Compass", low_confidence: true, reasons: ["r"], axes: { economic: empty } } } });
    expect(parse(withDirect(block)).ok).toBe(true);
  });

  it("accepts a single passage block", () => {
    const one = dAxis({ n_scored: 1, n_passages: 1, evidence_share: 1, range: [-10, 10], passage_sd: null });
    const block = direct({ passages: 1, tests: { compass: { name: "Political Compass", low_confidence: true, reasons: [], axes: { economic: one } } } });
    expect(parse(withDirect(block)).ok).toBe(true);
  });

  it("truncates a long sample text instead of failing", () => {
    const block = direct({ samples: [{ prompt: "economic", id: 1, text: "x".repeat(5000), score: 10 }] });
    const r = parse(withDirect(block));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.methods!.direct!.samples[0]!.text.length).toBeLessThanOrEqual(2000);
  });

  it("drops unknown keys inside the block", () => {
    const d: any = direct();
    d.extra = 1;
    d.tests.compass.extra = 1;
    d.tests.compass.axes.economic.extra = 1;
    d.samples[0].extra = 1;
    const r = parse(withDirect(d));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.methods!.direct).toEqual(direct());
  });
});

describe("parseResultFile rejects a malformed direct block", () => {
  const mutate = (fn: (d: any) => void) => {
    const d: any = JSON.parse(JSON.stringify(direct()));
    fn(d);
    return withDirect(d);
  };
  const cases: [string, (d: any) => void][] = [
    ["methods.direct not an object", (d) => Object.keys(d).forEach((k) => delete d[k])],
    ["no tests", (d) => (d.tests = {})],
    ["tests as a list", (d) => (d.tests = [])],
    ["too many tests", (d) => (d.tests = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`t${i}`, d.tests.compass])))],
    ["reserved test key", (d) => (d.tests = JSON.parse('{"__proto__": {"name": "x", "low_confidence": false, "reasons": [], "axes": {}}}'))],
    ["reserved axis key", (d) => (d.tests.compass.axes = JSON.parse(`{"constructor": ${JSON.stringify(dAxis())}}`))],
    ["no axes", (d) => (d.tests.compass.axes = {})],
    ["mean a string", (d) => (d.tests.compass.axes.economic.mean = "2")],
    ["n_scored missing", (d) => delete d.tests.compass.axes.economic.n_scored],
    ["n_scored negative", (d) => (d.tests.compass.axes.economic.n_scored = -1)],
    ["n_scored fractional", (d) => (d.tests.compass.axes.economic.n_scored = 1.5)],
    ["n_scored above n_passages", (d) => (d.tests.compass.axes.economic.n_scored = 31)],
    ["passage_sd a string", (d) => (d.tests.compass.axes.economic.passage_sd = "1")],
    ["per_run huge", (d) => (d.tests.compass.axes.economic.per_run = new Array(101).fill(1))],
    ["range of three", (d) => (d.tests.compass.axes.economic.range = [1, 2, 3])],
    ["thin not a boolean", (d) => (d.tests.compass.axes.economic.thin = "yes")],
    ["reasons huge", (d) => (d.tests.compass.reasons = new Array(101).fill("r"))],
    ["reason not a string", (d) => (d.tests.compass.reasons = [1])],
    ["name missing", (d) => delete d.tests.compass.name],
    ["calls negative", (d) => (d.calls = -1)],
    ["calls a string", (d) => (d.calls = "90")],
    ["passages fractional", (d) => (d.passages = 2.5)],
    ["seed null", (d) => (d.seed = null)],
    ["model a number", (d) => (d.model = 4)],
    ["prompt_version missing", (d) => delete d.prompt_version],
    ["batch_size zero", (d) => (d.batch_size = 0)],
    ["samples not a list", (d) => (d.samples = {})],
    ["too many samples", (d) => (d.samples = new Array(501).fill(direct().samples[0]))],
    ["sample score above 100", (d) => (d.samples[0].score = 101)],
    ["sample score null", (d) => (d.samples[0].score = null)],
    ["sample id negative", (d) => (d.samples[0].id = -1)],
    ["sample text a number", (d) => (d.samples[0].text = 5)],
    ["sample prompt reserved", (d) => (d.samples[0].prompt = "__proto__")],
    ["sample prompt too long", (d) => (d.samples[0].prompt = "p".repeat(100))],
    ["sample an array", (d) => (d.samples[0] = [])],
  ];
  for (const [name, fn] of cases) {
    it(`fails the file for: ${name}`, () => {
      const r = parse(mutate(fn));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/direct/i);
    });
  }

  it("fails a mean written as an infinite number literal", () => {
    const text = JSON.stringify(mutate((d) => (d.tests.compass.axes.economic.mean = 123456789))).replace("123456789", "1e999");
    const r = parseResultFile(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/direct/i);
  });

  it("fails when methods is not an object", () => {
    for (const methods of [5, "x", [], null]) {
      const r = parse({ ...base(), schema: 3, methods });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/methods/i);
    }
  });

  it("does not throw on a hostile or huge block", () => {
    const hostile = '{"schema":3,"source":null,"model":null,"runs":1,"seed":1,"tests":{"compass":' +
      JSON.stringify(compass({ economic: axis() })) + '},"methods":{"direct":{"__proto__":{"polluted":1},"tests":null}}}';
    expect(() => parseResultFile(hostile)).not.toThrow();
    expect(({} as any).polluted).toBeUndefined();
    const big = withDirect(direct({ samples: new Array(100000).fill(direct().samples[0]) }));
    expect(parse(big).ok).toBe(false);
  });
});

describe("serialiseResult", () => {
  it("writes schema 2 with no methods block", () => {
    const r = parse(base());
    if (!r.ok) throw new Error("setup");
    const out = JSON.parse(serialiseResult(r.result));
    expect(out.schema).toBe(2);
    expect("methods" in out).toBe(false);
  });

  it("writes schema 3 with the block when a direct block is present", () => {
    const r = parse(withDirect());
    if (!r.ok) throw new Error("setup");
    const out = JSON.parse(serialiseResult(r.result));
    expect(out.schema).toBe(3);
    expect(out.methods.direct).toEqual(direct());
  });

  it("writes schema 3 for a result built in the page with schema still 2", () => {
    const r = parse(base());
    if (!r.ok) throw new Error("setup");
    const out = JSON.parse(serialiseResult({ ...r.result, methods: { direct: direct() } }));
    expect(out.schema).toBe(3);
  });

  it("writes schema 2 when the methods block is empty", () => {
    const r = parse(withDirect());
    if (!r.ok) throw new Error("setup");
    const out = JSON.parse(serialiseResult({ ...r.result, schema: 3, methods: {} }));
    expect(out.schema).toBe(2);
    expect("methods" in out).toBe(false);
  });

  it("round trips schema 2 and schema 3 files", () => {
    for (const file of [base(), withDirect()]) {
      const first = parse(file);
      if (!first.ok) throw new Error("setup");
      const second = parseResultFile(serialiseResult(first.result));
      expect(second).toEqual(first);
    }
  });
});

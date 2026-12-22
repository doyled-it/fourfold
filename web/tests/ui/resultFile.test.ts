import { describe, expect, it } from "vitest";
import { parseResultFile, resultFileName } from "../../src/ui/resultFile";
import { axis, compass } from "./fixtures";

const valid = () => ({
  schema: 2,
  source: "doc.txt",
  model: "anthropic / claude-sonnet-5-5",
  runs: 3,
  seed: 1,
  tests: { compass: compass({ economic: axis(), social: axis() }) },
});

describe("parseResultFile", () => {
  it("accepts a schema 2 object", () => {
    const r = parseResultFile(JSON.stringify(valid()));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.tests["compass"]?.name).toBe("Political Compass");
  });
  it("accepts a schema 3 object without a methods block and reads it as schema 2", () => {
    const r = parseResultFile(JSON.stringify({ ...valid(), schema: 3 }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.result.schema).toBe(2);
      expect("methods" in r.result).toBe(false);
    }
  });
  it("ignores a methods block with no direct entry", () => {
    const r = parseResultFile(JSON.stringify({ ...valid(), schema: 3, methods: { other: {} } }));
    expect(r.ok).toBe(true);
    if (r.ok) expect("methods" in r.result).toBe(false);
  });
  it("accepts a list and uses the first result", () => {
    const r = parseResultFile(JSON.stringify([valid(), valid()]));
    expect(r.ok).toBe(true);
  });
  it("rejects an unknown schema with a plain message", () => {
    const r = parseResultFile(JSON.stringify({ ...valid(), schema: 1 }));
    expect(r).toEqual({
      ok: false,
      message: "This file uses result schema 1. This page reads schema 2 and 3.",
    });
  });
  it("rejects a file without a schema", () => {
    const r = parseResultFile(JSON.stringify({ economic: 1, social: 2 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/not a fourfold result/i);
  });
  it("rejects invalid JSON", () => {
    const r = parseResultFile("{nope");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/not valid JSON/i);
  });
  it("rejects a schema 2 file that has no readable tests", () => {
    expect(parseResultFile(JSON.stringify({ schema: 2, tests: {} })).ok).toBe(false);
    expect(parseResultFile(JSON.stringify({ schema: 2, tests: { compass: { axes: 3 } } })).ok).toBe(false);
  });
  it("rejects a test with a malformed axis", () => {
    const v = valid();
    (v.tests.compass.axes as Record<string, unknown>)["economic"] = { mean: "high" };
    expect(parseResultFile(JSON.stringify(v)).ok).toBe(false);
  });
});

describe("resultFileName", () => {
  it("is fixed", () => {
    expect(resultFileName()).toBe("fourfold-result.json");
  });
});

const prop = (over: Record<string, unknown> = {}) => ({
  id: 1,
  text: "Taxes should be higher.",
  counts: { agree: 2, not_addressed: 1 },
  basis_counts: { stated: 2 },
  guessed: {},
  modal: "agree",
  quote: "a quote",
  ...over,
});
const withTest = (patch: (t: Record<string, unknown>) => void) => {
  const v = valid() as unknown as { tests: { compass: Record<string, unknown> } };
  patch(v.tests.compass);
  return JSON.stringify(v);
};
const ok = (text: string) => parseResultFile(text).ok;

describe("parseResultFile validates every field the page renders", () => {
  it("accepts well formed propositions", () => {
    expect(ok(withTest((t) => (t["propositions"] = [prop(), prop({ id: 2, modal: null, quote: null })])))).toBe(true);
  });
  it.each([
    ["an empty object", [{}]],
    ["null", [null]],
    ["a string", ["x"]],
    ["a non-numeric id", [prop({ id: "1" })]],
    ["missing text", [prop({ text: undefined })]],
    ["a numeric text", [prop({ text: 5 })]],
    ["counts as an array", [prop({ counts: [1] })]],
    ["counts with a string value", [prop({ counts: { agree: "2" } })]],
    ["basis_counts null", [prop({ basis_counts: null })]],
    ["guessed with a negative value", [prop({ guessed: { agree: -1 } })]],
    ["a numeric modal", [prop({ modal: 3 })]],
    ["an object quote", [prop({ quote: {} })]],
  ])("rejects propositions with %s", (_name, props) => {
    expect(ok(withTest((t) => (t["propositions"] = props)))).toBe(false);
  });
  it.each([
    ["reasons that are not strings", { reasons: [1] }],
    ["a missing low_confidence", { low_confidence: undefined }],
    ["a string quotes_unverified", { quotes_unverified: "3" }],
    ["a negative quotes_unverified", { quotes_unverified: -1 }],
    ["axes as an array", { axes: [] }],
    ["an axis that is null", { axes: { economic: null } }],
    ["per_run holding strings", { axes: { economic: { ...axis(), per_run: ["a"] } } }],
    ["per_run that is not an array", { axes: { economic: { ...axis(), per_run: 3 } } }],
    ["a range with three numbers", { axes: { economic: { ...axis(), range: [1, 2, 3] } } }],
    ["a string thin flag", { axes: { economic: { ...axis(), thin: "yes" } } }],
    ["a missing low_confidence on an axis", { axes: { economic: { ...axis(), low_confidence: undefined } } }],
  ])("rejects a test with %s", (_name, patch) => {
    expect(ok(withTest((t) => Object.assign(t, patch)))).toBe(false);
  });
  it.each([
    ["a string runs", { runs: "3" }],
    ["a zero runs", { runs: 0 }],
    ["a huge runs", { runs: 1e9 }],
    ["a numeric source", { source: 5 }],
    ["an object model", { model: {} }],
    ["a string seed", { seed: "1" }],
  ])("rejects a file with %s", (_name, patch) => {
    expect(ok(JSON.stringify({ ...valid(), ...patch }))).toBe(false);
  });
});

describe("parseResultFile hardens against hostile files", () => {
  it("rejects __proto__, constructor and prototype keys anywhere in a keyed object", () => {
    const base = JSON.stringify(valid());
    expect(ok(base.replace('"compass":', '"__proto__":'))).toBe(false);
    expect(ok(base.replace('"economic":', '"constructor":'))).toBe(false);
    expect(ok(withTest((t) => (t["propositions"] = [prop({ counts: JSON.parse('{"__proto__": 1}') })])))).toBe(false);
  });
  it("rejects a mean written as an infinite number literal", () => {
    expect(ok(JSON.stringify(valid()).replace('"mean":0', '"mean":1e999'))).toBe(false);
  });
  it("does not pollute Object.prototype", () => {
    parseResultFile('{"schema":2,"__proto__":{"polluted":true},"tests":{}}');
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });
  it("drops unknown keys from the result it returns", () => {
    const text = withTest((t) => {
      t["extra"] = "<img src=x>";
      (t["axes"] as Record<string, Record<string, unknown>>)["economic"]!["note"] = 1;
    }).replace('"seed":1', '"seed":1,"junk":true');
    const r = parseResultFile(text);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(JSON.stringify(r.result)).not.toMatch(/extra|note|junk/);
    }
  });
  it("round trips a valid result unchanged", () => {
    const v = valid();
    const r = parseResultFile(JSON.stringify(v));
    expect(r.ok && r.result).toEqual(v);
  });
  it("rejects huge arrays and oversize files", () => {
    expect(ok(withTest((t) => (t["propositions"] = Array.from({ length: 2001 }, (_, i) => prop({ id: i })))))).toBe(false);
    expect(ok(withTest((t) => (t["reasons"] = Array.from({ length: 101 }, () => "r"))))).toBe(false);
    expect(ok(withTest((t) => (t["axes"] = { economic: { ...axis(), per_run: Array(101).fill(0) } })))).toBe(false);
    expect(ok(withTest((t) => (t["propositions"] = [prop({ text: "x".repeat(20_001) })])))).toBe(false);
    const r = parseResultFile(" ".repeat(6_000_000));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/too large/i);
  });
});


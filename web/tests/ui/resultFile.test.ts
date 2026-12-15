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
  it("accepts a list and uses the first result", () => {
    const r = parseResultFile(JSON.stringify([valid(), valid()]));
    expect(r.ok).toBe(true);
  });
  it("rejects an unknown schema with a plain message", () => {
    const r = parseResultFile(JSON.stringify({ ...valid(), schema: 1 }));
    expect(r).toEqual({
      ok: false,
      message: "This file uses result schema 1. This page reads schema 2 only.",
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

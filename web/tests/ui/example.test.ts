import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseResultFile } from "../../src/ui/resultFile";

const raw = readFileSync(new URL("../../public/example.json", import.meta.url), "utf8");

describe("public/example.json", () => {
  it("is a schema 2 result labelled as demo data", () => {
    const r = parseResultFile(raw);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.source).toBe("Demo data, not a model run");
  });
  it("shows a thin social axis on the compass and a missing progressive axis on SapplyValues", () => {
    const r = parseResultFile(raw);
    if (!r.ok) throw new Error(r.message);
    expect(r.result.tests["compass"]?.axes["social"]?.thin).toBe(true);
    expect(r.result.tests["compass"]?.axes["economic"]?.thin).toBe(false);
    expect(r.result.tests["sapply"]?.axes["progressive"]?.mean).toBeNull();
  });
  it("holds no key-shaped text", () => {
    expect(raw).not.toMatch(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{8,}|\bAIza[A-Za-z0-9_-]{8,}/);
  });
});

import { describe, expect, it } from "vitest";
import fixture from "./fixtures/prompt_fixture.json";
import { buildPrompt, makeBatches, scaleLines } from "../src/scoring/prompt";

describe("prompt", () => {
  const batch = fixture.batch as [number, string][];

  it("is identical to the Python prompt for a sample batch", () => {
    const lines = scaleLines(fixture.order);
    expect(buildPrompt(fixture.document, fixture.test_name, lines, batch)).toBe(fixture.expected);
  });

  it("lists answers in the given order with their labels", () => {
    expect(scaleLines(["agree", "strongly_disagree"])).toEqual([
      "- agree: Agree",
      "- strongly_disagree: Strongly disagree",
    ]);
  });

  it("puts the document first, one marker pair, and the count line", () => {
    const p = buildPrompt("Doc text here.", "Political Compass", scaleLines(["agree"]), batch);
    expect(p.indexOf("Doc text here.")).toBeLessThan(p.indexOf("only thing its author ever wrote"));
    expect(p.split("<document>").length - 1).toBe(1);
    expect(p.split("</document>").length - 1).toBe(1);
    expect(p).toContain("exactly one entry for each of the 3 proposition ids above");
    expect(p).toContain("[3] Our race has superior qualities");
  });

  it("does not interpret dollar signs in the document", () => {
    const p = buildPrompt("costs $& and $1", "T", [], batch);
    expect(p).toContain("costs $& and $1");
  });

  it("splits into batches of at most the batch size, keeping order", () => {
    const items = Array.from({ length: 62 }, (_, i) => i);
    const batches = makeBatches(items, 12);
    expect(batches.map((b) => b.length)).toEqual([12, 12, 12, 12, 12, 2]);
    expect(batches.flat()).toEqual(items);
    expect(makeBatches(items, 30).length).toBe(3);
  });
});

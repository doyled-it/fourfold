import { describe, expect, it } from "vitest";
import { axisStatus, formatScore, rangeText, summarize } from "../../src/ui/summary";
import { axis, compass, nullAxis } from "./fixtures";

describe("formatScore", () => {
  it("uses one decimal and never prints negative zero", () => {
    expect(formatScore(-3.24)).toBe("-3.2");
    expect(formatScore(4.1)).toBe("4.1");
    expect(formatScore(-0.01)).toBe("0.0");
    expect(formatScore(0)).toBe("0.0");
  });
});

describe("rangeText", () => {
  it("reads low to high", () => {
    expect(rangeText(axis({ range: [-5.1, -1.3] }))).toBe("-5.1 to -1.3");
  });
  it("is empty without a range", () => {
    expect(rangeText(nullAxis())).toBe("");
  });
});

describe("summarize", () => {
  it("names both axes with values and ranges", () => {
    const t = compass({
      economic: axis({ mean: -3.2, range: [-5.1, -1.3] }),
      social: axis({ mean: 4.1, range: [2.0, 6.2] }),
    });
    expect(summarize(t)).toBe("Economic -3.2 (range -5.1 to -1.3), social 4.1 (range 2.0 to 6.2)");
  });
  it("says not enough evidence for a null axis", () => {
    const t = compass({ economic: nullAxis(), social: axis({ mean: 1, range: null }) });
    expect(summarize(t)).toBe("Economic: not enough evidence, social 1.0");
  });
  it("handles a third axis", () => {
    const t = compass({
      economic: axis({ mean: 1, range: [0, 2] }),
      social: axis({ mean: 2, range: [1, 3] }),
      progressive: nullAxis(),
    });
    expect(summarize(t)).toBe("Economic 1.0 (range 0.0 to 2.0), social 2.0 (range 1.0 to 3.0), progressive: not enough evidence");
  });
});

describe("axisStatus", () => {
  it("covers each state", () => {
    expect(axisStatus(nullAxis())).toBe("Not enough evidence");
    expect(axisStatus(axis({ thin: true, low_confidence: true }))).toBe("Thin evidence");
    expect(axisStatus(axis({ low_confidence: true, spread: 3 }))).toBe("Runs disagree");
    expect(axisStatus(axis({ thin: true, low_confidence: true, spread: 3 }))).toBe("Thin evidence, runs disagree");
    expect(axisStatus(axis())).toBe("Enough evidence");
  });
});

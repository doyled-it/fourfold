import { describe, expect, it } from "vitest";
import { makeRng, shuffle } from "../src/scoring/rng";

describe("rng", () => {
  it("is deterministic for a seed string", () => {
    const a = makeRng("fourfold:1:1:compass");
    const b = makeRng("fourfold:1:1:compass");
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
  });

  it("differs between seed strings", () => {
    const a = makeRng("fourfold:1:1:compass");
    const b = makeRng("fourfold:1:2:compass");
    expect([a(), a(), a()]).not.toEqual([b(), b(), b()]);
  });

  it("yields floats in [0, 1)", () => {
    const r = makeRng("x");
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("shuffle returns a permutation and is reproducible", () => {
    const items = Array.from({ length: 62 }, (_, i) => i);
    const one = shuffle(items, makeRng("fourfold:7:1:compass"));
    const two = shuffle(items, makeRng("fourfold:7:1:compass"));
    expect(one).toEqual(two);
    expect([...one].sort((a, b) => a - b)).toEqual(items);
    expect(one).not.toEqual(items);
    expect(items).toEqual(Array.from({ length: 62 }, (_, i) => i)); // input untouched
  });

  it("shuffle handles empty and single lists", () => {
    expect(shuffle([], makeRng("a"))).toEqual([]);
    expect(shuffle([1], makeRng("a"))).toEqual([1]);
  });
});

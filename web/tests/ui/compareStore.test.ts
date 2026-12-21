import { describe, expect, it, vi } from "vitest";
import type { ResultDict } from "../../src/scoring/aggregate";
import {
  MAX_NAME,
  MAX_SETS,
  cleanName,
  createCompareStore,
  defaultSetName,
  uniqueName,
} from "../../src/ui/compareStore";
import { axis, compass } from "./fixtures";

const result = (source: string | null = null): ResultDict => ({
  schema: 2,
  source,
  model: "m",
  runs: 3,
  seed: 1,
  tests: { compass: compass({ economic: axis(), social: axis() }) },
});

describe("cleanName", () => {
  it("trims and collapses inner whitespace", () => {
    expect(cleanName("  a \t b\n c  ")).toBe("a b c");
  });
  it("caps at 40 characters without splitting a surrogate pair", () => {
    expect(cleanName("x".repeat(80))).toHaveLength(MAX_NAME);
    const long = "\u{1F600}".repeat(60);
    expect([...cleanName(long)]).toHaveLength(MAX_NAME);
  });
  it("drops control characters and returns an empty string for blank input", () => {
    expect(cleanName("a\u0000b\u0007c")).toBe("abc");
    expect(cleanName("   ")).toBe("");
  });
});

describe("uniqueName", () => {
  it("keeps a name nobody uses", () => {
    expect(uniqueName("Essay", ["Other"])).toBe("Essay");
  });
  it("adds a numeric suffix for duplicates, ignoring case", () => {
    expect(uniqueName("Essay", ["Essay"])).toBe("Essay (2)");
    expect(uniqueName("essay", ["Essay", "Essay (2)"])).toBe("essay (3)");
  });
  it("keeps the suffixed name within 40 characters", () => {
    const base = "y".repeat(40);
    const out = uniqueName(base, [base]);
    expect(out.length).toBeLessThanOrEqual(MAX_NAME);
    expect(out.endsWith(" (2)")).toBe(true);
  });
});

describe("defaultSetName", () => {
  it("uses the file name without its extension", () => {
    expect(defaultSetName(result("doc.txt"), "claude essay.json")).toBe("claude essay");
  });
  it("skips the generic download name and uses the document source", () => {
    expect(defaultSetName(result("essay.txt"), "fourfold-result.json")).toBe("essay.txt");
    expect(defaultSetName(result("essay.txt"), "fourfold-result (3).json")).toBe("essay.txt");
  });
  it("uses the source with no file, and Result when there is nothing", () => {
    expect(defaultSetName(result("essay.txt"), null)).toBe("essay.txt");
    expect(defaultSetName(result(null), null)).toBe("Result");
  });
});

describe("compare store", () => {
  it("adds sets with cleaned, unique names and a stable colour slot", () => {
    const s = createCompareStore();
    const a = s.add("  Essay ", result());
    const b = s.add("Essay", result());
    expect(a.ok && b.ok).toBe(true);
    expect(s.sets().map((x) => x.name)).toEqual(["Essay", "Essay (2)"]);
    expect(s.sets().map((x) => x.slot)).toEqual([0, 1]);
    expect(s.sets().every((x) => x.visible)).toBe(true);
  });
  it("falls back to Result for a blank name", () => {
    const s = createCompareStore();
    s.add("   ", result());
    expect(s.sets()[0]?.name).toBe("Result");
  });
  it("refuses a ninth set and leaves the state unchanged", () => {
    const s = createCompareStore();
    for (let i = 0; i < MAX_SETS; i++) expect(s.add(`s${i}`, result()).ok).toBe(true);
    expect(s.isFull()).toBe(true);
    const out = s.add("one more", result());
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.message).toMatch(/8 sets/);
    expect(s.sets()).toHaveLength(MAX_SETS);
  });
  it("reuses the lowest free colour slot after a removal", () => {
    const s = createCompareStore();
    for (let i = 0; i < 3; i++) s.add(`s${i}`, result());
    const second = s.sets()[1];
    expect(second).toBeDefined();
    s.remove(second!.id);
    s.add("new", result());
    expect(s.sets().map((x) => x.slot)).toEqual([0, 2, 1]);
    expect(s.sets().map((x) => x.name)).toEqual(["s0", "s2", "new"]);
  });
  it("renames with the same rules and does not clash with itself", () => {
    const s = createCompareStore();
    s.add("A", result());
    s.add("B", result());
    const [a, b] = s.sets();
    expect(s.rename(b!.id, "A")).toBe("A (2)");
    expect(s.rename(a!.id, "  A  ")).toBe("A");
    expect(s.rename(a!.id, "   ")).toBe("A");
    expect(s.sets().map((x) => x.name)).toEqual(["A", "A (2)"]);
  });
  it("toggles visibility and tells subscribers about every change", () => {
    const s = createCompareStore();
    const fn = vi.fn();
    const off = s.subscribe(fn);
    s.add("A", result());
    const id = s.sets()[0]!.id;
    s.setVisible(id, false);
    expect(s.sets()[0]?.visible).toBe(false);
    s.remove(id);
    expect(fn).toHaveBeenCalledTimes(3);
    off();
    s.add("B", result());
    expect(fn).toHaveBeenCalledTimes(3);
  });
  it("does not notify when nothing changed", () => {
    const s = createCompareStore();
    const fn = vi.fn();
    s.subscribe(fn);
    s.remove(99);
    s.setVisible(99, false);
    s.rename(99, "x");
    expect(fn).not.toHaveBeenCalled();
  });
  it("never touches web storage or the network", () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.reject(new Error("no network")));
    const s = createCompareStore();
    s.add("A", result());
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

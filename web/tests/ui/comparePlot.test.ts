import { describe, expect, it } from "vitest";
import palette from "../../../assets/brand/palette.json";
import {
  SHAPES,
  compareModel,
  markerGeometry,
  seriesColours,
  type Rect,
  type SeriesInput,
} from "../../src/ui/comparePlot";
import { toX, toY } from "../../src/ui/plot";
import { axis, compass, nullAxis } from "./fixtures";

const both = (e: number, s: number, over = {}) =>
  compass({ economic: axis({ mean: e, range: [e - 1, e + 1], per_run: [e, e], ...over }), social: axis({ mean: s, range: [s - 1, s + 1], per_run: [s, s], ...over }) });

const input = (id: number, name: string, test: SeriesInput["test"], over: Partial<SeriesInput> = {}): SeriesInput => ({
  id,
  slot: id - 1,
  name,
  test,
  visible: true,
  ...over,
});

const hits = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("compareModel", () => {
  it("draws one marker per visible set at the same place the single plot would", () => {
    const m = compareModel([input(1, "A", both(-4, 5)), input(2, "B", both(3, -2))], "compass");
    expect(m.series).toHaveLength(2);
    expect(m.series[0]?.point).toEqual({ cx: toX(-4), cy: toY(5) });
    expect(m.series[1]?.point).toEqual({ cx: toX(3), cy: toY(-2) });
    expect(m.viewBox).toBe("0 0 400 400");
  });

  it("gives every slot its own shape and colour", () => {
    expect(new Set(SHAPES).size).toBe(8);
    const m = compareModel(Array.from({ length: 8 }, (_, i) => input(i + 1, `S${i}`, both(i - 4, i - 4))), "compass");
    expect(new Set(m.series.map((s) => s.shape)).size).toBe(8);
    expect(new Set(seriesColours("light")).size).toBe(8);
    expect(new Set(seriesColours("dark")).size).toBe(8);
  });

  it("omits hidden sets from the plot but keeps them in the legend", () => {
    const m = compareModel([input(1, "A", both(0, 0)), input(2, "B", both(1, 1), { visible: false })], "compass");
    expect(m.series.map((s) => s.name)).toEqual(["A"]);
    expect(m.legend.map((l) => [l.name, l.visible, l.hasData])).toEqual([
      ["A", true, true],
      ["B", false, true],
    ]);
  });

  it("marks a set that lacks the chosen test as having no data", () => {
    const m = compareModel([input(1, "A", both(0, 0)), input(2, "B", undefined)], "compass");
    expect(m.series).toHaveLength(1);
    expect(m.legend[1]).toMatchObject({ name: "B", hasData: false });
  });

  it("fades the range box across a thin axis and keeps the mean filled", () => {
    const test = compass({ economic: axis({ mean: 2, range: [1, 3], thin: true }), social: axis({ mean: 2, range: [1, 3] }) });
    const s = compareModel([input(1, "A", test)], "compass").series[0];
    expect(s?.cloud?.box).toMatchObject({ fadeX: true, fadeY: false });
    expect(s?.cloud?.box?.edges.map((e) => e.side).sort()).toEqual(["bottom", "top"]);
  });
  it("builds the same detail for any number of sets, and says how to open it", () => {
    const many = compareModel([1, 2, 3, 4, 5].map((i) => input(i, `S${i}`, both(i, i))), "compass");
    expect(many.series[0]?.cloud?.runs[0]?.r).toBeGreaterThan(6);
    expect(many.legendText).toContain("Select a marker to see its runs");
    expect(many.legendText).not.toMatch(/dash|hollow|hover/);
  });
  it("notes thin evidence for a set, so it is visible without the box", () => {
    const thin = compass({ economic: axis({ mean: 1, range: [0, 2] }), social: axis({ mean: 2, range: [1, 3], thin: true, evidence_share: 0.26 }) });
    const m = compareModel([input(1, "A", thin)], "compass");
    expect(m.series[0]?.thin).toBe("Thin evidence on the social axis (26%).");
    expect(m.notes).toContain("A: thin evidence on the social axis (26%).");
  });
  it("keeps every run score reachable through its tooltip, with the set name", () => {
    const test = compass({ economic: axis({ mean: 2, range: [1, 3], per_run: [1, 3] }), social: axis({ mean: 2, range: [1, 3], per_run: [2, 2] }) });
    const s = compareModel([input(1, "Alpha", test)], "compass").series[0];
    expect(s?.cloud?.runs.map((r) => r.tip)).toEqual(["Alpha, run 1: economic 1.0, social 2.0", "Alpha, run 2: economic 3.0, social 2.0"]);
  });

  it("draws no point and no band for a null axis, and says so in a note and the legend chip", () => {
    const test = compass({ economic: nullAxis(), social: axis({ mean: 3, range: [2, 4] }) });
    const m = compareModel([input(1, "Essay", test)], "compass");
    const s = m.series[0];
    expect(s?.point).toBeNull();
    expect(s).not.toHaveProperty("bands");
    expect(s?.noEvidence).toBe(true);
    expect(m.notes).toContain("Essay: no questionnaire point (no evidence on the economic axis)");
    expect(m.legend[0]?.note).toBe("no point (no evidence on the economic axis)");
  });

  it("says so when both axes are null", () => {
    const test = compass({ economic: nullAxis(), social: nullAxis() });
    const m = compareModel([input(1, "A", test)], "compass");
    expect(m.series[0]?.point).toBeNull();
    expect(m.series[0]?.noEvidence).toBe(true);
    expect(m.notes).toContain("A: no questionnaire point (no evidence on the economic and social axes)");
  });

  it("says when nothing is shown", () => {
    expect(compareModel([], "compass").empty).toMatch(/Add a result/);
    const hiddenOnly = compareModel([input(1, "A", both(0, 0), { visible: false })], "compass");
    expect(hiddenOnly.empty).toMatch(/hidden/i);
  });

  it("shortens long names on the plot but keeps them whole in the legend", () => {
    const long = "A very long document name that goes on and on";
    const m = compareModel([input(1, long, both(0, 0))], "compass");
    expect(m.series[0]?.label?.text.length).toBeLessThanOrEqual(16);
    expect(m.series[0]?.label?.text.endsWith("…")).toBe(true);
    expect(m.legend[0]?.name).toBe(long);
  });

  it("places 8 labels on 8 coincident points without overlap, and inside the square", () => {
    const m = compareModel(Array.from({ length: 8 }, (_, i) => input(i + 1, `Same place ${i}`, both(1, 1))), "compass");
    const boxes = m.series.map((s) => s.label?.box as Rect);
    expect(boxes.every(Boolean)).toBe(true);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) expect(hits(boxes[i] as Rect, boxes[j] as Rect), `${i} vs ${j}`).toBe(false);
      const b = boxes[i] as Rect;
      expect(b.x).toBeGreaterThanOrEqual(28);
      expect(b.y).toBeGreaterThanOrEqual(28);
      expect(b.x + b.w).toBeLessThanOrEqual(372);
      expect(b.y + b.h).toBeLessThanOrEqual(372);
    }
  });

  it("puts a lone label right beside its marker, with no leader (no float error pushes it away)", () => {
    for (const [e, sc] of [[6, 6], [-4.76, 2.14], [3, 0], [7, -6], [-2, 3]] as const) {
      const m = compareModel([input(1, "set1", both(e, sc))], "compass");
      const l = m.series[0]?.label;
      expect(l?.leader, `${e},${sc}`).toBeNull();
    }
  });

  it("keeps labels clear of every marker when points sit near a corner", () => {
    const sets = Array.from({ length: 6 }, (_, i) => input(i + 1, `Corner ${i}`, both(9 - i * 0.2, 9 - i * 0.2)));
    const m = compareModel(sets, "compass");
    for (const s of m.series) {
      for (const other of m.series) {
        const p = other.point as { cx: number; cy: number };
        const marker: Rect = { x: p.cx - 6, y: p.cy - 6, w: 12, h: 12 };
        expect(hits(s.label?.box as Rect, marker)).toBe(false);
      }
    }
  });

  it("is deterministic", () => {
    const sets = [input(1, "A", both(1, 1)), input(2, "B", both(1.2, 1.1)), input(3, "C", both(1, 1.3))];
    expect(compareModel(sets, "compass")).toEqual(compareModel(sets, "compass"));
  });

  it("describes the sets for the plot's accessible name", () => {
    const m = compareModel([input(1, "A", both(-4, 5))], "compass");
    expect(m.ariaLabel).toContain("A: Economic -4.0");
    expect(m.ariaLabel).toContain("1 set");
  });
});

describe("compareModel with a progressive axis", () => {
  const sapply = (prog: ReturnType<typeof axis>, e = 0, s = 0) =>
    compass({ economic: axis({ mean: e }), social: axis({ mean: s }), progressive: prog }, { name: "SapplyValues" });

  it("puts a horizontal strip under the square, so labels stay horizontal and the width stays 400", () => {
    const m = compareModel([input(1, "A", sapply(axis({ mean: 4, range: [3, 5] })))], "sapply");
    expect(m.width).toBe(400);
    expect(m.height).toBeGreaterThan(400);
    expect(m.strip).not.toBeNull();
    const e = m.series[0]?.strip;
    expect(e?.cx).toBe(toX(4));
    expect(e?.box?.x).toBe(toX(3));
    expect(e?.box?.width).toBe(toX(5) - toX(3));
    expect(m.strip?.ends.map((l) => l.text)).toEqual(["Conservative", "Progressive"]);
  });

  it("fades a thin progressive range box at both ends and draws the run dots on the strip", () => {
    const e = compareModel([input(1, "A", sapply(axis({ mean: 4, range: [3, 5], per_run: [3, 5], thin: true })))], "sapply").series[0]?.strip;
    expect(e?.box).toMatchObject({ fadeX: true, fadeY: false });
    expect(e?.box?.edges.map((x) => x.side).sort()).toEqual(["bottom", "top"]);
    expect(e?.runs.map((r) => r.tx)).toEqual([toX(3), toX(5)]);
  });

  it("lists a set with a null progressive axis under the strip instead of drawing a point", () => {
    const m = compareModel([input(1, "Essay", sapply(nullAxis()))], "sapply");
    expect(m.series[0]?.strip).toBeNull();
    expect(m.strip?.missing.map((x) => x.text)).toEqual(["Essay: not enough evidence"]);
  });

  it("does not overlap strip labels for coincident points", () => {
    const sets = Array.from({ length: 8 }, (_, i) => input(i + 1, `Same ${i}`, sapply(axis({ mean: 2 }), i, i)));
    const m = compareModel(sets, "sapply");
    const boxes = m.series.map((s) => s.strip?.label.box as Rect);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(hits(boxes[i] as Rect, boxes[j] as Rect)).toBe(false);
    expect(Math.max(...boxes.map((b) => b.y + b.h))).toBeLessThanOrEqual(m.height);
  });

  it("keeps the frame the same size when a set is hidden", () => {
    const a = input(1, "A", sapply(axis({ mean: 1 })));
    const b = input(2, "B", sapply(axis({ mean: 2 })));
    expect(compareModel([a, { ...b, visible: false }], "sapply").width).toBe(400);
    expect(compareModel([a, b], "sapply").viewBox.startsWith("0 0 400")).toBe(true);
  });
});

describe("markerGeometry", () => {
  it("returns a circle for circle and a polygon centred on the point for the rest", () => {
    expect(markerGeometry("circle", 10, 20, 6)).toEqual({ kind: "circle", cx: 10, cy: 20, r: 6 });
    for (const shape of SHAPES.filter((s) => s !== "circle")) {
      const g = markerGeometry(shape, 100, 100, 7);
      expect(g.kind).toBe("polygon");
      if (g.kind === "polygon") {
        const pts = g.points.split(" ").map((p) => p.split(",").map(Number) as [number, number]);
        expect(pts.length).toBeGreaterThanOrEqual(3);
        expect(pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
        const near = pts.every(([x, y]) => Math.hypot(x - 100, y - 100) <= 12);
        expect(near, shape).toBe(true);
      }
    }
  });
});

// ------------------------------------------------------------------ colour

const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]: [number, number, number]): number => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a: [number, number, number], b: [number, number, number]): number => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const over = (fg: [number, number, number], a: number, bg: [number, number, number]): [number, number, number] =>
  fg.map((c, i) => c * a + (bg[i] as number) * (1 - a)) as [number, number, number];

describe("series colours", () => {
  const tints = (bg: string, alpha: number) => {
    const base = hex(bg);
    return [base, ...Object.values(palette.source).map((h) => over(hex(h), alpha, base))];
  };
  it("keep 3:1 against the plot background and every quadrant tint, in light and dark", () => {
    const light = tints(palette.background, palette.alpha);
    const dark = tints("#12151a", 0.42);
    for (const [name, colours, backgrounds] of [
      ["light", seriesColours("light"), light],
      ["dark", seriesColours("dark"), dark],
    ] as const) {
      for (const c of colours) {
        for (const bg of backgrounds) expect(ratio(hex(c), bg), `${name} ${c}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe("compareModel label and tag room", () => {
  it("keeps a set's name label clear of its thin-evidence tags", () => {
    const test = compass({
      economic: axis({ mean: 1, range: [0, 2], per_run: [1, 1] }),
      social: axis({ mean: -3, range: [-5, -1], per_run: [-3, -3], thin: true, evidence_share: 0.26 }),
    });
    const m = compareModel([input(1, "Demo data, not a model run", test)], "compass");
    const s = m.series[0]!;
    expect(s.cloud?.tags.length).toBeGreaterThan(0);
    const label = s.label!.box;
    for (const t of s.cloud!.tags) {
      const w = Math.max(...t.lines.map((l) => Array.from(l).length)) * 15 * 0.58 + 4;
      const x = t.anchor === "start" ? t.x : t.anchor === "end" ? t.x - w : t.x - w / 2;
      const tagBox = { x, y: t.y - 14, w, h: 14 * t.lines.length + 4 };
      expect(hits(label, tagBox), `label ${JSON.stringify(label)} vs tag ${JSON.stringify(tagBox)}`).toBe(false);
    }
  });
});

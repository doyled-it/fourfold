import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { boxEls, cloudModel, laneOffsets, nudge, runEls, spokeEls, stripCloud, tagEls } from "../../src/ui/cloud";
import { PAD, SIZE, toX, toY } from "../../src/ui/geometry";
import { axis, compass, nullAxis } from "./fixtures";

const { document } = parseHTML("<!doctype html><html><body></body></html>");
(globalThis as unknown as { document: Document }).document = document as unknown as Document;

const OPTS = { runRadius: 8, spokes: true, tags: true };

const both = () =>
  compass({
    economic: axis({ mean: -4, range: [-6, -2], per_run: [-5, -4, -3], evidence_share: 0.7 }),
    social: axis({ mean: 5, range: [3, 7], per_run: [4, 5, 6], evidence_share: 0.6 }),
  });

describe("nudge", () => {
  it("leaves well separated points where they are", () => {
    expect(nudge([{ x: 0, y: 0 }, { x: 100, y: 0 }], 17)).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }]);
  });
  it("pushes overlapping points apart to at least the minimum distance, deterministically", () => {
    const pts = [{ x: 50, y: 50 }, { x: 50, y: 50 }, { x: 52, y: 51 }];
    const a = nudge(pts, 17);
    expect(nudge(pts, 17)).toEqual(a);
    for (let i = 0; i < a.length; i++) {
      for (let j = i + 1; j < a.length; j++) {
        expect(Math.hypot(a[i]!.x - a[j]!.x, a[i]!.y - a[j]!.y)).toBeGreaterThanOrEqual(16);
      }
    }
  });
});

describe("laneOffsets", () => {
  it("keeps isolated values in the middle lane and moves close ones aside", () => {
    expect(laneOffsets([10, 100, 200], 17)).toEqual([0, 0, 0]);
    const close = laneOffsets([10, 14, 18], 17);
    expect(new Set(close).size).toBe(3);
  });
});

describe("cloudModel", () => {
  it("is null unless both compass axes have a mean", () => {
    expect(cloudModel(compass({ economic: nullAxis(), social: axis() }), OPTS)).toBeNull();
    expect(cloudModel(compass({ economic: axis(), social: nullAxis() }), OPTS)).toBeNull();
  });
  it("puts the mean at economic x, social y", () => {
    const c = cloudModel(both(), OPTS)!;
    expect(c.mean).toEqual({ cx: toX(-4), cy: toY(5) });
  });
  it("draws each run at its own economic and social score, numbered from 1", () => {
    const c = cloudModel(both(), { ...OPTS, runRadius: 1 })!;
    expect(c.runs.map((r) => r.n)).toEqual([1, 2, 3]);
    expect(c.runs.map((r) => [r.tx, r.ty])).toEqual([
      [toX(-5), toY(4)],
      [toX(-4), toY(5)],
      [toX(-3), toY(6)],
    ]);
    expect(c.runs[0]!.tip).toBe("Run 1: economic -5.0, social 4.0");
  });
  it("keeps run numbers when a run has no score, and skips that run", () => {
    const t = compass({
      economic: axis({ mean: 1, range: [0, 2], per_run: [1, null, 3] }),
      social: axis({ mean: 1, range: [0, 2], per_run: [1, 2, null] }),
    });
    const c = cloudModel(t, OPTS)!;
    expect(c.runs.map((r) => r.n)).toEqual([1]);
  });
  it("moves overlapping run dots apart but keeps their true position for the tooltip", () => {
    const t = compass({
      economic: axis({ mean: 1, range: [0, 2], per_run: [1, 1, 1] }),
      social: axis({ mean: 1, range: [0, 2], per_run: [1, 1, 1] }),
    });
    const c = cloudModel(t, OPTS)!;
    expect(new Set(c.runs.map((r) => `${r.cx.toFixed(1)},${r.cy.toFixed(1)}`)).size).toBe(3);
    expect(c.runs.every((r) => r.tx === toX(1) && r.ty === toY(1))).toBe(true);
  });
  it("keeps run dots inside the square", () => {
    const t = compass({
      economic: axis({ mean: 10, range: [9, 10], per_run: [10, 10, 10] }),
      social: axis({ mean: 10, range: [9, 10], per_run: [10, 10, 10] }),
    });
    for (const r of cloudModel(t, OPTS)!.runs) {
      expect(r.cx).toBeLessThanOrEqual(PAD + SIZE - 8);
      expect(r.cy).toBeGreaterThanOrEqual(PAD + 8);
    }
  });
  it("draws a spoke from the mean to every run dot, or none when asked not to", () => {
    expect(cloudModel(both(), OPTS)!.spokes).toHaveLength(3);
    expect(cloudModel(both(), { ...OPTS, spokes: false })!.spokes).toHaveLength(0);
  });
  it("draws a box over the range on both axes, with crisp edges on enough evidence", () => {
    const b = cloudModel(both(), OPTS)!.box!;
    expect(b.x).toBe(toX(-6));
    expect(b.width).toBe(toX(-2) - toX(-6));
    expect(b.y).toBe(toY(7));
    expect(b.height).toBe(toY(3) - toY(7));
    expect(b.fadeX).toBe(false);
    expect(b.fadeY).toBe(false);
    expect(b.edges.map((e) => e.side).sort()).toEqual(["bottom", "left", "right", "top"]);
  });
  it("fades a thin axis and draws no edge across it", () => {
    const t = both();
    t.axes["social"] = axis({ mean: 5, range: [3, 7], per_run: [4, 5, 6], thin: true, evidence_share: 0.26 });
    const b = cloudModel(t, OPTS)!.box!;
    expect(b.fadeY).toBe(true);
    expect(b.fadeX).toBe(false);
    expect(b.edges.map((e) => e.side).sort()).toEqual(["left", "right"]);
  });
  it("names a thin axis and its evidence share in a tag", () => {
    const t = both();
    t.axes["social"] = axis({ mean: 5, range: [3, 7], per_run: [4, 5, 6], thin: true, evidence_share: 0.26 });
    const c = cloudModel(t, OPTS)!;
    expect(c.tags).toHaveLength(1);
    expect(c.tags[0]!.lines).toEqual(["Social axis", "thin evidence 26%"]);
    expect(cloudModel(t, { ...OPTS, tags: false })!.tags).toHaveLength(0);
    expect(cloudModel(both(), OPTS)!.tags).toHaveLength(0);
  });
  it("gives a box with no range no box, and a box at least 8 units across", () => {
    const t = compass({ economic: axis({ mean: 1, range: null }), social: axis({ mean: 1, range: null }) });
    expect(cloudModel(t, OPTS)!.box).toBeNull();
    const tiny = compass({ economic: axis({ mean: 1, range: [1, 1] }), social: axis({ mean: 1, range: [1, 1] }) });
    const b = cloudModel(tiny, OPTS)!.box!;
    expect(b.width).toBeGreaterThanOrEqual(8);
    expect(b.height).toBeGreaterThanOrEqual(8);
  });
  it("prefixes a name onto the tooltips when given one", () => {
    const c = cloudModel(both(), { ...OPTS, name: "Essay" })!;
    expect(c.runs[1]!.tip).toBe("Essay, run 2: economic -4.0, social 5.0");
  });
});

describe("drawing helpers", () => {
  const c = cloudModel(
    (() => {
      const t = both();
      t.axes["economic"] = axis({ mean: -4, range: [-6, -2], per_run: [-5, -4, -3], thin: true, evidence_share: 0.3 });
      return t;
    })(),
    OPTS,
  )!;
  it("draws a masked fill and only the crisp edges, with no dashes", () => {
    const out = boxEls(c.box!, "t1");
    const html = [...out.defs, out.box].map((e) => e.outerHTML).join("");
    expect(html).toContain("<mask");
    expect(html).toContain("cloud-fill");
    expect(html.match(/cloud-edge/g)).toHaveLength(2);
    expect(html).not.toContain("dasharray");
  });
  it("draws no mask when no axis is thin", () => {
    const out = boxEls(cloudModel(both(), OPTS)!.box!, "t2");
    expect(out.defs).toHaveLength(0);
  });
  it("numbers the run dots and gives each a title with its scores", () => {
    const els = runEls(c.runs, true);
    expect(els).toHaveLength(3);
    expect(els[1]!.textContent).toContain("2");
    expect(els[1]!.querySelector("title")?.textContent).toBe("Run 2: economic -4.0, social 5.0");
  });
  it("leaves the numbers off when asked, keeping the title", () => {
    const els = runEls(c.runs, false);
    expect(els[0]!.querySelector("text")).toBeNull();
    expect(els[0]!.querySelector("title")).not.toBeNull();
  });
  it("draws spokes and a two line tag", () => {
    expect(spokeEls(c.spokes)).toHaveLength(3);
    const tag = tagEls(c.tags)[0]!;
    expect(tag.querySelectorAll("tspan")).toHaveLength(2);
  });
});

describe("a single run", () => {
  const one = () =>
    compass({
      economic: axis({ mean: -4, range: [-6, -2], per_run: [-4], evidence_share: 0.7 }),
      social: axis({ mean: 5, range: [3, 7], per_run: [5], evidence_share: 0.6 }),
    });
  it("draws only the mean, with no box, run dot or spoke", () => {
    const c = cloudModel(one(), OPTS)!;
    expect(c.box).toBeNull();
    expect(c.runs).toEqual([]);
    expect(c.spokes).toEqual([]);
    expect(c.mean.cx).toBe(toX(-4));
  });
  it("draws no box or run dot on the side bar either", () => {
    const s = stripCloud(axis({ mean: 3, range: [1, 5], per_run: [3], evidence_share: 0.8 }), OPTS)!;
    expect(s.box).toBeNull();
    expect(s.runs).toEqual([]);
    expect(s.spokes).toEqual([]);
  });
});

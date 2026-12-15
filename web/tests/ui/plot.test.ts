import { describe, expect, it } from "vitest";
import { plotModel, toX, toY } from "../../src/ui/plot";
import { axis, compass, nullAxis } from "./fixtures";

const both = () =>
  compass({
    economic: axis({ mean: -4, range: [-6, -2], per_run: [-5, -4, -3] }),
    social: axis({ mean: 5, range: [3, 7], per_run: [4, 5, 6] }),
  });

describe("geometry", () => {
  it("maps 0 to the centre and +-10 to the square edges, y up", () => {
    expect(toX(0)).toBe(200);
    expect(toY(0)).toBe(200);
    expect(toX(-10)).toBe(28);
    expect(toX(10)).toBe(372);
    expect(toY(10)).toBe(28);
    expect(toY(-10)).toBe(372);
  });
  it("clips beyond +-10", () => {
    expect(toX(25)).toBe(372);
    expect(toY(-99)).toBe(372);
  });
});

describe("plotModel with both axes", () => {
  const m = plotModel(both());
  it("has four quadrants with the right hues", () => {
    const byKey = Object.fromEntries(m.quadrants.map((q) => [q.key, q]));
    expect(byKey["auth_left"]).toMatchObject({ hue: "red", x: 28, y: 28, width: 172, height: 172 });
    expect(byKey["auth_right"]).toMatchObject({ hue: "blue", x: 200, y: 28 });
    expect(byKey["lib_left"]).toMatchObject({ hue: "green", x: 28, y: 200 });
    expect(byKey["lib_right"]).toMatchObject({ hue: "yellow", x: 200, y: 200 });
  });
  it("labels the four sides like the CLI plot", () => {
    expect(m.labels.map((l) => l.text).sort()).toEqual(["Authority", "Left", "Liberty", "Right"]);
  });
  it("draws one point at economic x, social y", () => {
    expect(m.point).toEqual({ cx: toX(-4), cy: toY(5), hollow: false });
    expect(m.bands).toHaveLength(0);
    expect(m.message).toBeNull();
  });
  it("draws a horizontal bar for economic and a vertical bar for social through the point", () => {
    const [econ, social] = m.marks;
    expect(econ?.axis).toBe("economic");
    expect(econ?.bar).toEqual({ x1: toX(-6), y1: toY(5), x2: toX(-2), y2: toY(5) });
    expect(social?.bar).toEqual({ x1: toX(-4), y1: toY(3), x2: toX(-4), y2: toY(7) });
  });
  it("draws faint per-run dots along each bar", () => {
    const [econ, social] = m.marks;
    expect(econ?.runs).toEqual([-5, -4, -3].map((v) => ({ cx: toX(v), cy: toY(5) })));
    expect(social?.runs).toEqual([4, 5, 6].map((v) => ({ cx: toX(-4), cy: toY(v) })));
  });
  it("solid by default and no thin word in the legend", () => {
    expect(m.marks.every((k) => !k.dashed)).toBe(true);
    expect(m.legend.toLowerCase()).not.toContain("thin");
  });
  it("summary and aria label come from the same text", () => {
    expect(m.summary).toBe("Economic -4.0 (range -6.0 to -2.0), social 5.0 (range 3.0 to 7.0)");
    expect(m.ariaLabel).toBe(`Political Compass. ${m.summary}`);
  });
});

describe("label placement", () => {
  const sq = (m: ReturnType<typeof plotModel>) => m.square;
  const label = (m: ReturnType<typeof plotModel>, text: string) => m.labels.find((l) => l.text === text)!;
  it("keeps the four side labels clear of the square, whatever the font size up to 20px", () => {
    const m = plotModel(both());
    // Glyphs reach about 15 units on the reading-up side and 5 on the other.
    expect(label(m, "Authority").y + 5).toBeLessThan(sq(m).y);
    expect(label(m, "Liberty").y - 15).toBeGreaterThan(sq(m).y + sq(m).size);
    expect(label(m, "Left").x + 5).toBeLessThan(sq(m).x);
    expect(label(m, "Right").x - 5).toBeGreaterThan(sq(m).x + sq(m).size);
  });
  it("keeps every label inside the viewBox", () => {
    const m = plotModel(both());
    expect(label(m, "Authority").y - 15).toBeGreaterThanOrEqual(0);
    expect(label(m, "Liberty").y + 5).toBeLessThanOrEqual(m.height);
    expect(label(m, "Left").x - 15).toBeGreaterThanOrEqual(0);
    expect(label(m, "Right").x + 15).toBeLessThanOrEqual(m.width);
  });
  it("has the same side margins on all four sides", () => {
    const m = plotModel(both());
    expect(sq(m).x).toBe(m.height - sq(m).y - sq(m).size);
  });
  it("puts the strip labels beside the strip, rotated, clear of the Right label", () => {
    const m = plotModel(compass({ economic: axis(), social: axis(), progressive: axis() }, { name: "SapplyValues" }));
    const prog = label(m, "Progressive");
    const cons = label(m, "Conservative");
    expect(prog.rotate).toBe(-90);
    expect(cons.rotate).toBe(-90);
    expect(prog.x).toBeGreaterThan(m.strip!.x + m.strip!.width);
    expect(label(m, "Right").x + 15).toBeLessThanOrEqual(m.strip!.x);
    expect(prog.x + 15).toBeLessThanOrEqual(m.width);
    expect(prog.anchor).toBe("end");
    expect(cons.anchor).toBe("start");
  });
});

describe("thin axes", () => {
  it("dashes the range, hollows the point and says thin in the legend", () => {
    const t = both();
    t.axes["social"] = axis({ mean: 5, range: [3, 7], per_run: [5], thin: true, low_confidence: true });
    const m = plotModel(t);
    expect(m.point?.hollow).toBe(true);
    expect(m.marks.find((k) => k.axis === "social")?.dashed).toBe(true);
    expect(m.marks.find((k) => k.axis === "economic")?.dashed).toBe(false);
    expect(m.legend).toContain("thin");
    expect(m.legend).toContain("social");
  });
});

describe("one null axis", () => {
  it("never draws a point; draws a full-width band at the social value", () => {
    const t = compass({ economic: nullAxis(), social: axis({ mean: 4, range: [2, 6] }) });
    const m = plotModel(t);
    expect(m.point).toBeNull();
    expect(m.marks).toHaveLength(0);
    expect(m.bands).toHaveLength(1);
    const band = m.bands[0]!;
    expect(band.orientation).toBe("horizontal");
    expect(band.x).toBe(28);
    expect(band.width).toBe(344);
    expect(band.line.y1).toBe(toY(4));
    expect(band.y).toBeLessThanOrEqual(toY(6) + 0.001);
    expect(band.y + band.height).toBeGreaterThanOrEqual(toY(2) - 0.001);
    expect(band.label).toBe("Economic axis: not enough evidence");
    expect(m.message).toBeNull();
  });
  it("draws a full-height band at the economic value when social is null", () => {
    const t = compass({ economic: axis({ mean: -3, range: [-5, -1] }), social: nullAxis() });
    const m = plotModel(t);
    expect(m.point).toBeNull();
    const band = m.bands[0]!;
    expect(band.orientation).toBe("vertical");
    expect(band.y).toBe(28);
    expect(band.height).toBe(344);
    expect(band.line.x1).toBe(toX(-3));
    expect(band.label).toBe("Social axis: not enough evidence");
  });
  it("dashes the band line when the present axis is thin", () => {
    const t = compass({ economic: nullAxis(), social: axis({ mean: 4, range: [2, 6], thin: true }) });
    const band = plotModel(t).bands[0]!;
    expect(band.dashed).toBe(true);
  });
});

describe("both axes null", () => {
  it("has no point, no band and a centred message", () => {
    const m = plotModel(compass({ economic: nullAxis(), social: nullAxis() }));
    expect(m.point).toBeNull();
    expect(m.marks).toHaveLength(0);
    expect(m.bands).toHaveLength(0);
    expect(m.message).toEqual({ text: "Not enough evidence on either axis", x: 200, y: 200 });
  });
});

describe("clipping", () => {
  it("clips the point, the range and the run dots at +-10", () => {
    const t = compass({
      economic: axis({ mean: 12, range: [8, 15], per_run: [14, -30] }),
      social: axis({ mean: -11, range: [-20, -9], per_run: [-11] }),
    });
    const m = plotModel(t);
    expect(m.point?.cx).toBe(372);
    expect(m.point?.cy).toBe(372);
    const econ = m.marks[0]!;
    expect(econ.bar?.x1).toBe(toX(8));
    expect(econ.bar?.x2).toBe(372);
    expect(econ.runs.map((r) => r.cx)).toEqual([372, 28]);
    expect(m.marks[1]!.bar?.y1).toBe(372);
  });
  it("skips null run scores", () => {
    const t = compass({
      economic: axis({ mean: 1, range: [0, 2], per_run: [1, null, 1] }),
      social: axis({ mean: 1, range: [0, 2], per_run: [null, 1] }),
    });
    const m = plotModel(t);
    expect(m.marks[0]!.runs).toHaveLength(2);
    expect(m.marks[1]!.runs).toHaveLength(1);
  });
  it("draws a point with no bar when the range is missing", () => {
    const t = compass({ economic: axis({ mean: 1, range: null }), social: axis({ mean: 1, range: null }) });
    expect(plotModel(t).marks[0]!.bar).toBeNull();
  });
});

describe("third axis", () => {
  const sapply = (prog: ReturnType<typeof axis>) =>
    compass(
      {
        economic: axis({ mean: 1, range: [0, 2] }),
        social: axis({ mean: 2, range: [1, 3] }),
        progressive: prog,
      },
      { name: "SapplyValues" },
    );
  it("adds a strip beside the square with a point and a vertical range", () => {
    const m = plotModel(sapply(axis({ mean: -6, range: [-8, -4], per_run: [-7, -5] })));
    expect(m.strip).not.toBeNull();
    expect(m.width).toBeGreaterThan(400);
    expect(m.strip!.x).toBeGreaterThan(372);
    const mark = m.strip!.mark!;
    expect(mark.point.cy).toBe(toY(-6));
    expect(mark.point.cx).toBe(m.strip!.centerX);
    expect(mark.bar).toEqual({ x1: m.strip!.centerX, y1: toY(-8), x2: m.strip!.centerX, y2: toY(-4) });
    expect(mark.runs).toHaveLength(2);
    expect(m.labels.map((l) => l.text)).toEqual(expect.arrayContaining(["Progressive", "Conservative"]));
  });
  it("draws no point when the third axis is null", () => {
    const m = plotModel(sapply(nullAxis()));
    expect(m.strip!.mark).toBeNull();
    expect(m.strip!.notice).toBe("not enough evidence");
    expect(m.point).not.toBeNull();
  });
  it("a thin third axis is dashed and hollow", () => {
    const m = plotModel(sapply(axis({ mean: 3, range: [1, 5], thin: true })));
    expect(m.strip!.mark!.dashed).toBe(true);
    expect(m.strip!.mark!.point.hollow).toBe(true);
    expect(m.legend).toContain("progressive");
  });
  it("compass has no strip and keeps the 400 square", () => {
    const m = plotModel(both());
    expect(m.strip).toBeNull();
    expect(m.viewBox).toBe("0 0 400 400");
  });
});

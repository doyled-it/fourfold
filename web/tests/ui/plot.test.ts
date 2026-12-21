import { describe, expect, it } from "vitest";
import { parseHTML } from "linkedom";
import { plotModel, renderPlot, toX, toY } from "../../src/ui/plot";
import { axis, compass, nullAxis } from "./fixtures";

const { document } = parseHTML("<!doctype html><html><body></body></html>");
(globalThis as unknown as { document: Document }).document = document as unknown as Document;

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
  it("draws the mean at economic x, social y, with no band and no message", () => {
    expect(m.cloud?.mean).toEqual({ cx: toX(-4), cy: toY(5) });
    expect(m.bands).toHaveLength(0);
    expect(m.message).toBeNull();
  });
  it("draws every run as a numbered dot at its own economic and social score", () => {
    expect(m.cloud?.runs.map((r) => [r.n, r.tx, r.ty])).toEqual([
      [1, toX(-5), toY(4)],
      [2, toX(-4), toY(5)],
      [3, toX(-3), toY(6)],
    ]);
    expect(m.cloud?.spokes).toHaveLength(3);
  });
  it("draws a box over the range", () => {
    expect(m.cloud?.box).toMatchObject({ x: toX(-6), y: toY(7), fadeX: false, fadeY: false });
  });
  it("has a faint grid and numbers at -5 and 5 on both axes", () => {
    expect(m.gridLines).toHaveLength(4);
    expect(m.ticks.map((t) => t.text)).toEqual(["-5", "-5", "5", "5"]);
  });
  it("explains the dots and the box, with no dash or hollow wording", () => {
    expect(m.legend).toContain("numbered dot");
    expect(m.legend).not.toMatch(/dash|hollow/i);
    expect(m.legend.toLowerCase()).not.toContain("evidence is thin");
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
  const thin = () => {
    const t = both();
    t.axes["social"] = axis({ mean: 5, range: [3, 7], per_run: [4, 6], thin: true, low_confidence: true, evidence_share: 0.26 });
    return t;
  };
  it("fades the box across a thin axis, draws no edge there, and tags the share", () => {
    const c = plotModel(thin()).cloud!;
    expect(c.box?.fadeY).toBe(true);
    expect(c.box?.fadeX).toBe(false);
    expect(c.box?.edges.map((e) => e.side).sort()).toEqual(["left", "right"]);
    expect(c.tags.map((g) => g.lines)).toEqual([["Social axis", "thin evidence 26%"]]);
  });
  it("keeps the mean a filled marker, never a hollow one", () => {
    const root = renderPlot(plotModel(thin()));
    expect(root.querySelectorAll(".cloud-mean")).toHaveLength(1);
    expect(root.outerHTML).not.toMatch(/hollow|dash/);
  });
  it("says in the legend which axis is thin", () => {
    const m = plotModel(thin());
    expect(m.legend).toContain("thin on the social axis");
  });
});

describe("one null axis", () => {
  it("never draws a point; draws a full-width band at the social value", () => {
    const t = compass({ economic: nullAxis(), social: axis({ mean: 4, range: [2, 6] }) });
    const m = plotModel(t);
    expect(m.cloud).toBeNull();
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
    expect(m.cloud).toBeNull();
    const band = m.bands[0]!;
    expect(band.orientation).toBe("vertical");
    expect(band.y).toBe(28);
    expect(band.height).toBe(344);
    expect(band.line.x1).toBe(toX(-3));
    expect(band.label).toBe("Social axis: not enough evidence");
  });
});

describe("both axes null", () => {
  it("has no point, no band and a centred message", () => {
    const m = plotModel(compass({ economic: nullAxis(), social: nullAxis() }));
    expect(m.cloud).toBeNull();
    expect(m.bands).toHaveLength(0);
    expect(m.message).toEqual({ text: "Not enough evidence on either axis", x: 200, y: 200 });
  });
});

describe("clipping", () => {
  it("clips the mean, the box and the run dots at +-10", () => {
    const t = compass({
      economic: axis({ mean: 12, range: [8, 15], per_run: [14, -30] }),
      social: axis({ mean: -11, range: [-20, -9], per_run: [-11, -11] }),
    });
    const c = plotModel(t).cloud!;
    expect(c.mean).toEqual({ cx: 372, cy: 372 });
    expect(c.box!.x + c.box!.width).toBeLessThanOrEqual(372);
    expect(c.box!.y + c.box!.height).toBeLessThanOrEqual(372);
    for (const r of c.runs) {
      expect(r.cx).toBeGreaterThanOrEqual(28);
      expect(r.cx).toBeLessThanOrEqual(372);
      expect(r.cy).toBeLessThanOrEqual(372);
    }
  });
  it("skips a run that lacks either score, and keeps the other run numbers", () => {
    const t = compass({
      economic: axis({ mean: 1, range: [0, 2], per_run: [1, null, 1] }),
      social: axis({ mean: 1, range: [0, 2], per_run: [null, 1, 1] }),
    });
    expect(plotModel(t).cloud!.runs.map((r) => r.n)).toEqual([3]);
  });
  it("draws the mean with no box when the range is missing", () => {
    const t = compass({ economic: axis({ mean: 1, range: null }), social: axis({ mean: 1, range: null }) });
    const c = plotModel(t).cloud!;
    expect(c.box).toBeNull();
    expect(c.mean).toEqual({ cx: toX(1), cy: toY(1) });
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
  it("adds a side bar beside the square with a mean, numbered runs and a range box", () => {
    const m = plotModel(sapply(axis({ mean: -6, range: [-8, -4], per_run: [-7, -5] })));
    expect(m.strip).not.toBeNull();
    expect(m.width).toBeGreaterThan(400);
    expect(m.strip!.x).toBeGreaterThan(372);
    const c = m.strip!.cloud!;
    expect(c.mean).toEqual({ cx: m.strip!.centerX, cy: toY(-6) });
    expect(c.box).toMatchObject({ y: toY(-4), height: toY(-8) - toY(-4), fadeY: false });
    expect(c.runs.map((r) => [r.n, r.ty])).toEqual([
      [1, toY(-7)],
      [2, toY(-5)],
    ]);
    expect(m.labels.map((l) => l.text)).toEqual(expect.arrayContaining(["Progressive", "Conservative"]));
  });
  it("keeps every run dot of the side bar inside the bar", () => {
    const m = plotModel(sapply(axis({ mean: -5, range: [-6, -4], per_run: [-5, -5.1, -4.9, -5.05, -4.95] })));
    for (const r of m.strip!.cloud!.runs) {
      expect(r.cx - r.r).toBeGreaterThanOrEqual(m.strip!.x - 1);
      expect(r.cx + r.r).toBeLessThanOrEqual(m.strip!.x + m.strip!.width + 1);
    }
  });
  it("draws no mean when the third axis is null", () => {
    const m = plotModel(sapply(nullAxis()));
    expect(m.strip!.cloud).toBeNull();
    expect(m.strip!.notice).toBe("not enough evidence");
    expect(m.cloud).not.toBeNull();
  });
  it("a thin third axis fades its box and tags the share, with no dash and no hollow marker", () => {
    const m = plotModel(sapply(axis({ mean: 3, range: [1, 5], thin: true, evidence_share: 0.33 })));
    expect(m.strip!.cloud!.box!.fadeY).toBe(true);
    expect(m.strip!.cloud!.tag?.lines).toEqual(["thin 33%"]);
    expect(m.legend).toContain("progressive");
    const html = renderPlot(m).outerHTML;
    expect(html).not.toMatch(/hollow|dash/);
  });
  it("compass has no strip and keeps the 400 square", () => {
    const m = plotModel(both());
    expect(m.strip).toBeNull();
    expect(m.viewBox).toBe("0 0 400 400");
  });
});

describe("a single run", () => {
  it("says there is no range in the legend, and draws no box", () => {
    const t = compass({ economic: axis({ mean: 2, range: [1, 3], per_run: [2] }), social: axis({ mean: -1, range: [-2, 0], per_run: [-1] }) });
    const m = plotModel(t);
    expect(m.cloud?.box).toBeNull();
    expect(m.cloud?.runs).toEqual([]);
    expect(m.legend).toContain("single run");
  });
});

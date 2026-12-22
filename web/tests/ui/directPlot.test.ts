import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import type { DirectTestResult } from "../../src/scoring/direct";
import { mountPlot, plotModel, renderPlot, toX, toY } from "../../src/ui/plot";
import { maoResult } from "./methodsFixture";

const { document } = parseHTML("<!doctype html><html><body></body></html>");
(globalThis as unknown as { document: Document }).document = document as unknown as Document;

const mao = maoResult();
const q = () => structuredClone(mao.tests["compass"]!);
const d = (): DirectTestResult => structuredClone(mao.methods!.direct!.tests["compass"]!);
const model = () => plotModel(q(), d());
const marks = (root: Element) => Array.from(root.querySelectorAll('[data-mean][role="button"]'));

describe("plotModel with a direct test", () => {
  it("has no direct part without one, so the plot is unchanged", () => {
    expect(plotModel(q()).direct).toBeNull();
  });

  it("puts the direct marker at its own scores and joins the pair with a connector", () => {
    const m = model();
    expect(m.direct?.compass?.mean).toEqual({ cx: toX(-7.1), cy: toY(3.2) });
    expect(m.direct?.connector).toEqual({ x1: toX(-2.8), y1: toY(0.5), x2: toX(-7.1), y2: toY(3.2) });
  });

  it("draws the direct range box, crisp on an axis with enough evidence", () => {
    const box = model().direct?.compass?.box;
    expect(box).toMatchObject({ fadeX: false, fadeY: false });
    expect(box?.edges).toHaveLength(4);
  });

  it("fades the direct box across a thin axis, as for the questionnaire", () => {
    const t = d();
    Object.assign(t.axes["social"]!, { thin: true, n_scored: 12 });
    const box = plotModel(q(), t).direct?.compass?.box;
    expect(box).toMatchObject({ fadeX: false, fadeY: true });
    expect(box?.edges.map((e) => e.side).sort()).toEqual(["left", "right"]);
  });

  it("tags the direct marker with how many passages were scored, per axis", () => {
    const tag = model().direct?.compass?.tags[0];
    expect(tag?.lines).toEqual(["Economic: 92 of 385 passages", "Social: 154 of 385 passages"]);
  });

  it("puts the tag on the far side of the direct marker from the questionnaire marker, past its label", () => {
    const m = model();
    const tag = m.direct!.compass!.tags[0]!;
    const dy = m.direct!.compass!.mean.cy;
    const qy = m.cloud!.mean.cy;
    expect(dy).toBeLessThan(qy);
    expect(tag.y).toBeLessThan(dy - 30);
    const t = d();
    Object.assign(t.axes["social"]!, { mean: -6, range: [-6.1, -5.9] });
    const below = plotModel(q(), t);
    expect(below.direct!.compass!.tags[0]!.y).toBeGreaterThan(below.direct!.compass!.mean.cy + 30);
  });

  it("has no direct marker, a note, and no connector when the direct axis has no score", () => {
    const t = d();
    Object.assign(t.axes["economic"]!, { mean: null, range: null, not_enough_evidence: true });
    const m = plotModel(q(), t);
    expect(m.direct?.compass).toBeNull();
    expect(m.direct?.connector).toBeNull();
    expect(m.direct?.notes).toEqual(["Direct placement has no score on the economic axis, so it has no marker."]);
  });

  it("draws a direct marker alone when the questionnaire has no marker, with no connector", () => {
    const t = q();
    Object.assign(t.axes["economic"]!, { mean: null, range: null, not_enough_evidence: true, per_run: [null] });
    const m = plotModel(t, d());
    expect(m.cloud).toBeNull();
    expect(m.direct?.compass?.mean).toEqual({ cx: toX(-7.1), cy: toY(3.2) });
    expect(m.direct?.connector).toBeNull();
  });

  it("puts the progressive axis on the side bar, joined by a vertical connector", () => {
    const m = plotModel(structuredClone(mao.tests["sapply"]!), structuredClone(mao.methods!.direct!.tests["sapply"]!));
    expect(m.direct?.strip?.mean.cy).toBe(toY(-4));
    expect(m.direct?.strip?.mean.cx).toBe(m.strip?.cloud?.mean.cx);
    expect(m.direct?.stripConnector).toMatchObject({ x1: m.strip?.cloud?.mean.cx, x2: m.strip?.cloud?.mean.cx, y1: toY(-2), y2: toY(-4) });
  });

  it("names each marker with its method, its scores, and how to press it", () => {
    const m = model();
    expect(m.direct?.name).toBe(
      "Political Compass, direct placement: Economic -7.1 (range -7.2 to -7.0), social 3.2 (range 3.1 to 3.4). Marker has a cut-out centre.",
    );
    expect(m.name).toBe("Political Compass");
  });

  it("says in the legend what solid and cut-out mean, with no dash or hollow wording", () => {
    const m = model();
    expect(m.legend).toContain("Solid marker: questionnaire");
    expect(m.legend).toContain("cut-out centre: direct placement");
    expect(m.legend).not.toMatch(/dash|hollow/i);
  });
});

describe("renderPlot with both methods", () => {
  const root = (opts: Parameters<typeof renderPlot>[1] = {}) => renderPlot(model(), opts);

  it("draws a solid questionnaire marker, a cut-out direct marker and a connector, in view both", () => {
    const r = root();
    expect(r.querySelectorAll(".method-mark-q")).toHaveLength(1);
    expect(r.querySelectorAll(".method-mark-d")).toHaveLength(1);
    expect(r.querySelectorAll(".method-connector")).toHaveLength(1);
    expect(Array.from(r.querySelectorAll(".plot-method-label")).map((e) => e.textContent).sort()).toEqual(["Direct placement", "Questionnaire"]);
  });

  it("gives each marker an accessible name that says which method", () => {
    const names = marks(root()).map((e) => e.getAttribute("aria-label"));
    expect(names).toHaveLength(2);
    expect(names.some((n) => n?.startsWith("Political Compass, questionnaire: Economic -2.8"))).toBe(true);
    expect(names.some((n) => n?.startsWith("Political Compass, direct placement: Economic -7.1"))).toBe(true);
    expect(names.every((n) => /Press to show its range( and each run)?\.$/.test(n ?? ""))).toBe(true);
    expect(root({ selected: "direct" }).querySelector('[data-method="direct"]')?.getAttribute("aria-label")).toMatch(/Press to hide its range\.$/);
  });

  it("states thin evidence in the questionnaire marker's name", () => {
    const name = marks(root()).map((e) => e.getAttribute("aria-label")).find((n) => n?.includes("questionnaire"));
    expect(name).toContain("Thin evidence on the social axis (38%).");
  });

  it("shows only the questionnaire marker in view questionnaire, and only the direct one in view direct", () => {
    const qv = root({ view: "questionnaire" });
    expect(qv.querySelectorAll(".method-mark-d")).toHaveLength(0);
    expect(qv.querySelectorAll(".method-connector")).toHaveLength(0);
    expect(marks(qv)).toHaveLength(1);
    const dv = root({ view: "direct" });
    expect(dv.querySelectorAll(".method-mark-q")).toHaveLength(0);
    expect(dv.querySelectorAll(".method-connector")).toHaveLength(0);
    expect(dv.querySelectorAll(".plot-method-label")).toHaveLength(0);
    expect(marks(dv)).toHaveLength(1);
  });

  it("selecting the direct marker shows its box and passage tag, and no run dots", () => {
    const r = root({ selected: "direct" });
    expect(r.querySelectorAll(".cloud-box")).toHaveLength(1);
    expect(r.querySelectorAll(".cloud-run")).toHaveLength(0);
    expect(r.querySelectorAll(".cloud-spoke")).toHaveLength(0);
    expect(r.querySelector(".cloud-tag")?.textContent).toContain("92 of 385 passages");
    expect(r.getAttribute("class")).toContain("is-open");
  });

  it("selecting the questionnaire marker keeps box plus numbered run dots, and the direct marker plain", () => {
    const r = root({ selected: "questionnaire" });
    expect(r.querySelectorAll(".cloud-run")).toHaveLength(3);
    expect(r.querySelectorAll(".cloud-box")).toHaveLength(1);
    expect(r.querySelector('[data-method="direct"]')?.getAttribute("aria-pressed")).toBe("false");
  });

  it("draws the direct marker on the side bar for the progressive axis", () => {
    const m = plotModel(structuredClone(mao.tests["sapply"]!), structuredClone(mao.methods!.direct!.tests["sapply"]!));
    const r = renderPlot(m);
    expect(r.querySelectorAll(".method-mark-d")).toHaveLength(2);
    expect(r.querySelectorAll(".method-connector")).toHaveLength(2);
  });

  it("writes no inline style and no fill attribute", () => {
    const html = root({ selected: "direct" }).outerHTML;
    expect(html).not.toContain("style=");
    expect(html).not.toMatch(/ fill="/);
  });
});

describe("mountPlot hint", () => {
  it("says range, not runs, when the plot has direct placement", () => {
    expect(mountPlot(model()).querySelector(".plot-hint")?.textContent).toBe("Select a marker to see its range");
  });
});

describe("mountPlot with both methods", () => {
  const press = (el: Element) => el.dispatchEvent(new (el.ownerDocument.defaultView as unknown as { Event: typeof Event }).Event("click", { bubbles: true }));
  const direct = (h: Element) => h.querySelector('[data-method="direct"]')!;
  const quest = (h: Element) => h.querySelector('[data-method="questionnaire"]')!;

  it("toggles the direct marker, switches to the questionnaire one, and closes on a second press", () => {
    const holder = mountPlot(model());
    document.body.append(holder);
    press(direct(holder));
    expect(direct(holder).getAttribute("aria-pressed")).toBe("true");
    expect(holder.querySelectorAll(".cloud-run")).toHaveLength(0);
    press(quest(holder));
    expect(quest(holder).getAttribute("aria-pressed")).toBe("true");
    expect(direct(holder).getAttribute("aria-pressed")).toBe("false");
    expect(holder.querySelectorAll(".cloud-run")).toHaveLength(3);
    press(quest(holder));
    expect(quest(holder).getAttribute("aria-pressed")).toBe("false");
    expect(holder.querySelectorAll(".cloud-run")).toHaveLength(0);
  });

  it("draws only the questionnaire marker when the view hides direct", () => {
    const hidden = mountPlot(model(), { view: "questionnaire" });
    expect(hidden.querySelector('[data-method="direct"]')).toBeNull();
    press(quest(hidden));
    expect(quest(hidden).getAttribute("aria-pressed")).toBe("true");
  });

  it("closes the selection on Escape", () => {
    const holder = mountPlot(model());
    document.body.append(holder);
    press(direct(holder));
    const key = new (document.defaultView as unknown as { Event: typeof Event }).Event("keydown", { bubbles: true }) as Event & { key?: string };
    Object.assign(key, { key: "Escape" });
    document.dispatchEvent(key);
    expect(direct(holder).getAttribute("aria-pressed")).toBe("false");
  });
});

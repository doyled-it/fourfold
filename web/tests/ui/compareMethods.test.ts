import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { agreementFor } from "../../src/ui/methods";
import {
  compareModel,
  exportCompareSvg,
  mountCompare,
  renderCompare,
  type Rect,
  type SeriesInput,
} from "../../src/ui/comparePlot";
import { toX, toY } from "../../src/ui/plot";
import { SETS, compareResults, resultFor } from "../fixtures/compareSets";

const { document } = parseHTML("<!doctype html><html><body></body></html>");
(globalThis as unknown as { document: Document }).document = document as unknown as Document;

const inputs = (n = 8): SeriesInput[] =>
  compareResults()
    .slice(0, n)
    .map((r, i) => ({ id: i + 1, slot: i, name: SETS[i]?.file ?? "x", test: r.tests["compass"], direct: r.methods?.direct?.tests["compass"], visible: true }));

const hits = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("compareModel with direct placement", () => {
  const model = compareModel(inputs(), "compass");
  const mao = model.series.find((s) => s.name === "mao");

  it("gives a set with a direct block a second point at the direct score, and a connector", () => {
    expect(mao?.point).toEqual({ cx: toX(-2.8), cy: toY(0.5) });
    expect(mao?.direct?.point).toEqual({ cx: toX(-7.1), cy: toY(3.2) });
    expect(mao?.direct?.connector).toMatchObject({ x1: toX(-2.8), y1: toY(0.5), x2: toX(-7.1), y2: toY(3.2) });
  });

  it("leaves a set without a direct block exactly as it was", () => {
    const plain = model.series.find((s) => s.name === "plain");
    expect(plain?.direct).toBeNull();
  });

  it("names the two markers by method, with the thin note for direct", () => {
    expect(mao?.direct?.name).toContain("direct placement");
    const bakunin = model.series.find((s) => s.name === "bakunin");
    expect(bakunin?.direct?.thin).toContain("Thin evidence on the economic axis");
  });

  it("omits the connector when the markers nearly touch, and keeps both points", () => {
    const m = compareModel(
      [
        {
          id: 1,
          slot: 0,
          name: "close",
          test: resultFor({ ...SETS[0]!, econ: [[1, 0, 2, 0.5, [1, 1, 1]], [1.1, 0.5, 1.5, 50]], social: [[1, 0, 2, 0.5, [1, 1, 1]], [1.1, 0.5, 1.5, 50]] }).tests["compass"],
          direct: resultFor({ ...SETS[0]!, econ: [[1, 0, 2, 0.5, [1, 1, 1]], [1.1, 0.5, 1.5, 50]], social: [[1, 0, 2, 0.5, [1, 1, 1]], [1.1, 0.5, 1.5, 50]] }).methods?.direct?.tests["compass"],
          visible: true,
        },
      ],
      "compass",
    );
    const s = m.series[0]!;
    expect(s.direct?.connector).toBeNull();
    expect(s.direct!.draw!.cx - s.point!.cx).toBeGreaterThan(3);
  });

  it("never lets a label cover either marker of any set", () => {
    const boxes = (s: (typeof model.series)[number]): Rect[] =>
      [s.point, s.direct?.point].filter((p): p is { cx: number; cy: number } => !!p).map((p) => ({ x: p.cx - 7, y: p.cy - 7, w: 14, h: 14 }));
    for (const s of model.series) {
      if (!s.label) continue;
      for (const o of model.series) for (const b of boxes(o)) expect(hits(s.label.box, b), `${s.name} label over ${o.name}`).toBe(false);
    }
  });

  it("view 'questionnaire' hides the direct points and 'direct' hides the questionnaire ones", () => {
    const q = compareModel(inputs(), "compass", "questionnaire");
    expect(q.series.every((s) => s.direct === null)).toBe(true);
    const d = compareModel(inputs(), "compass", "direct");
    const mussolini = d.series.find((s) => s.name === "mussolini");
    expect(mussolini?.point).toBeNull();
    expect(mussolini?.direct?.point).not.toBeNull();
    expect(d.series.find((s) => s.name === "plain")?.point).toBeNull();
    expect(d.notes).toContain("plain: no direct placement result");
    expect(d.series.find((s) => s.name === "mussolini")?.label).not.toBeNull();
  });

  it("notes an axis with no direct score and draws no direct marker", () => {
    const set = inputs(1);
    const d = set[0]!.direct!;
    d.axes["social"] = { ...d.axes["social"]!, mean: null, range: null, not_enough_evidence: true };
    const m = compareModel(set, "compass");
    expect(m.series[0]?.direct?.point ?? null).toBeNull();
    expect(m.notes.some((n) => n.includes("no score on the social axis"))).toBe(true);
  });

  it("handles all eight sets, with a legend that says which sets have a direct marker", () => {
    const eight = compareModel(inputs(), "compass");
    expect(eight.series).toHaveLength(8);
    expect(eight.legend.filter((l) => l.hasDirect)).toHaveLength(7);
    expect(eight.hasDirect).toBe(true);
    expect(eight.legendText).toContain("cut-out centre");
    expect(compareModel(inputs().slice(7), "compass").hasDirect).toBe(false);
  });
});

describe("renderCompare with direct placement", () => {
  const model = compareModel(inputs(), "compass");
  const all = (root: Element, sel: string) => [...root.querySelectorAll(sel)];

  it("draws a cut-out marker and a connector for each set with a direct block, and no extra for the plain set", () => {
    const root = renderCompare(model);
    expect(all(root, ".method-mark-d")).toHaveLength(7);
    expect(all(root, ".method-cut")).toHaveLength(7);
    expect(all(root, ".method-connector").length).toBeGreaterThanOrEqual(6);
    expect(all(root, "[data-method='direct'][role='button']")).toHaveLength(7);
    expect(all(root, "[data-method='questionnaire'][role='button']")).toHaveLength(8);
  });

  it("gives each marker an accessible name that says which method it is", () => {
    const root = renderCompare(model);
    const names = all(root, "[role='button']").map((b) => b.getAttribute("aria-label") ?? "");
    expect(names.filter((n) => n.includes("direct placement") && n.includes("cut-out centre"))).toHaveLength(7);
    expect(names.filter((n) => n.includes("questionnaire") && n.includes("solid")).length).toBe(7);
  });

  it("opening the direct marker draws its box and passage tag but no run dots", () => {
    const root = renderCompare(model, { openId: 2, openMethod: "direct" });
    expect(all(root, ".cloud-run")).toHaveLength(0);
    expect(all(root, ".cloud-box").length).toBeGreaterThan(0);
    expect(root.textContent).toContain("154 of 385 passages");
  });

  it("opening the questionnaire marker of a paired set keeps the runs and box and omits the direct box", () => {
    const root = renderCompare(model, { openId: 2 });
    expect(all(root, ".cloud-run")).toHaveLength(3);
    expect(root.textContent).not.toContain("154 of 385 passages");
  });

  it("fades every other set's markers and connectors together", () => {
    const root = renderCompare(model, { openId: 2, openMethod: "direct" });
    const dim = all(root, ".cmp-series.is-dim");
    expect(dim.length).toBeGreaterThan(0);
    for (const g of dim) expect(g.getAttribute("data-set")).not.toBe("2");
    const mao = all(root, ".cmp-series[data-set='2']:not(.cmp-top)");
    expect(mao.every((g) => !g.classList.contains("is-dim"))).toBe(true);
    const faded = dim.filter((g) => g.querySelector(".method-connector"));
    expect(faded.length).toBeGreaterThan(0);
  });

  it("draws the direct strip marker when sets have a progressive axis", () => {
    const withStrip = inputs(2).map((i) => ({
      ...i,
      test: { ...i.test!, axes: { ...i.test!.axes, progressive: { ...i.test!.axes["economic"]!, mean: 3, range: [2, 4] as [number, number] } } },
      direct: { ...i.direct!, axes: { ...i.direct!.axes, progressive: { ...i.direct!.axes["economic"]!, mean: 5, range: [4, 6] as [number, number], n_scored: 50 } } },
    }));
    const m = compareModel(withStrip, "compass");
    expect(m.series[0]?.direct?.strip).not.toBeNull();
    const root = renderCompare(m);
    expect(all(root, ".method-mark-d").length).toBe(4);
  });

  it("is plain and unchanged for sets without direct blocks", () => {
    const plain = compareModel(inputs().slice(7), "compass");
    const root = renderCompare(plain);
    expect(all(root, ".method-mark")).toHaveLength(0);
    expect(all(root, ".cmp-mark")).toHaveLength(1);
  });
});

describe("mountCompare selection", () => {
  const model = compareModel(inputs(), "compass");
  const click = (el: Element) => {
    const ev = new (document.defaultView as unknown as { Event: typeof Event }).Event("click", { bubbles: true });
    el.dispatchEvent(ev);
  };

  it("pressing the direct marker opens that method, and pressing the questionnaire marker of the same set switches", () => {
    const seen: [number | null, string][] = [];
    const holder = mountCompare(model, null, (id, method) => seen.push([id, method ?? "questionnaire"]));
    document.body.append(holder);
    click(holder.querySelector("[data-set='2'] [data-method='direct'][role='button']")!);
    expect(seen.at(-1)).toEqual([2, "direct"]);
    click(holder.querySelector("[data-set='2'] [data-method='questionnaire'][role='button']")!);
    expect(seen.at(-1)).toEqual([2, "questionnaire"]);
    click(holder.querySelector("[data-set='2'] [data-method='questionnaire'][role='button']")!);
    expect(seen.at(-1)?.[0]).toBeNull();
  });
});

describe("exportCompareSvg with direct placement", () => {
  const model = compareModel(inputs(), "compass");
  const svg = exportCompareSvg(model, "Political Compass", 2, "direct");

  it("draws both markers, the connector and a legend that explains them", () => {
    expect(svg).toContain("method-mark-d");
    expect(svg).toContain("method-cut");
    expect(svg).toContain("method-connector");
    expect(svg).toContain("Marker with a cut-out centre: direct placement");
    expect(svg).toContain("cut-out centre");
    expect(svg).toContain("154 of 385 passages");
  });

  it("is well formed XML with no external reference and no script", () => {
    const doc = parseHTML(svg).document;
    expect(doc).toBeTruthy();
    expect(svg.startsWith("<?xml")).toBe(true);
    expect(svg).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
    expect(svg).not.toMatch(/<script|<image|href=/);
    const opens = (svg.match(/<(?!\/|\?|!)[^>]*[^/]>/g) ?? []).length;
    const closes = (svg.match(/<\/[a-z]+>/g) ?? []).length;
    expect(opens).toBe(closes);
  });

  it("an export without direct sets has no method classes", () => {
    const plain = exportCompareSvg(compareModel(inputs().slice(7), "compass"), "Political Compass");
    expect(plain).not.toContain("method-mark");
  });
});

describe("agreement across a compare set", () => {
  it("Lenin disagrees on the social axis and the plain set has no agreement", () => {
    const lenin = agreementFor(resultFor(SETS[6]!), "compass");
    expect(lenin?.axes["social"]).toBe("disagree");
    expect(agreementFor(resultFor(SETS[7]!), "compass")).toBeNull();
  });
});

import { parseHTML } from "linkedom";
import { beforeEach, describe, expect, it } from "vitest";
import type { ResultDict } from "../../src/scoring/aggregate";
import type { DirectAxis, DirectTestResult } from "../../src/scoring/direct";
import { hasPoint } from "../../src/scoring/point";
import { compareModel, type SeriesInput } from "../../src/ui/comparePlot";
import { directPlotModel } from "../../src/ui/directPlot";
import { agreementFor, renderMethodsPanel } from "../../src/ui/methods";
import { plotModel, renderPlot } from "../../src/ui/plot";
import { renderTestPanel, runTable } from "../../src/ui/results";
import { summarize, thinSentence } from "../../src/ui/summary";
import { axis, compass, hiddenAxis } from "./fixtures";

beforeEach(() => {
  const { document } = parseHTML("<!doctype html><html><body></body></html>");
  (globalThis as unknown as { document: Document }).document = document as unknown as Document;
});

const dAxis = (over: Partial<DirectAxis> = {}): DirectAxis => ({
  mean: 2.5, spread: null, min: 2.5, max: 2.5, per_run: [2.5], evidence_share: 0.9, range: [2, 3],
  thin: false, low_confidence: false, not_enough_evidence: false, n_scored: 27, n_passages: 30, passage_sd: 1.2,
  ...over,
});
const hiddenD = (over: Partial<DirectAxis> = {}): DirectAxis =>
  dAxis({ n_scored: 7, evidence_share: 7 / 30, thin: true, low_confidence: true, not_enough_evidence: true, ...over });
const dTest = (econ: DirectAxis, social: DirectAxis): DirectTestResult => ({
  name: "Political Compass", low_confidence: false, reasons: [], axes: { economic: econ, social },
});

const hiddenEcon = () => compass({ economic: hiddenAxis(), social: axis({ mean: 2, range: [1, 3] }) });

describe("hasPoint", () => {
  it("needs a mean and an axis above its floor", () => {
    expect(hasPoint({ mean: 1, not_enough_evidence: false })).toBe(true);
    expect(hasPoint({ mean: 1, not_enough_evidence: true })).toBe(false);
    expect(hasPoint({ mean: null, not_enough_evidence: true })).toBe(false);
  });
});

describe("summaries", () => {
  it("says not enough evidence for an axis below the floor, though it has a mean", () => {
    expect(summarize(hiddenEcon())).toBe("Economic: not enough evidence, social 2.0 (range 1.0 to 3.0)");
  });
  it("does not call a hidden axis thin", () => {
    expect(thinSentence(hiddenEcon())).toBeNull();
  });
});

describe("single plot", () => {
  it("draws no cloud and no band for a hidden axis", () => {
    const m = plotModel(hiddenEcon());
    expect(m.cloud).toBeNull();
    expect(m).not.toHaveProperty("bands");
    expect(m.message).toBeNull();
  });
  it("says there is no point when both axes are hidden", () => {
    const m = plotModel(compass({ economic: hiddenAxis(), social: hiddenAxis() }));
    expect(m.cloud).toBeNull();
    expect(m.message?.text).toBe("Not enough evidence on either axis");
  });
  it("draws no marker for a hidden progressive axis", () => {
    const m = plotModel(compass({ economic: axis(), social: axis(), progressive: hiddenAxis() }));
    expect(m.strip?.cloud).toBeNull();
    expect(m.strip?.notice).toBe("not enough evidence");
  });
  it("renders no mean marker in the SVG", () => {
    const root = renderPlot(plotModel(compass({ economic: hiddenAxis(), social: axis() })));
    expect(root.querySelectorAll('[data-mean][role="button"]')).toHaveLength(0);
  });
  it("names the missing point when direct placement still has one", () => {
    const m = plotModel(compass({ economic: hiddenAxis(), social: hiddenAxis() }), dTest(dAxis(), dAxis({ mean: -1 })));
    expect(m.message?.text).toBe("No questionnaire point");
    // Baseline above the centre line: the tick numbers sit below it (y = 213).
    expect(m.message!.y).toBeLessThanOrEqual(188);
    expect(m.notes).toEqual(["No questionnaire point (economic and social axes below the evidence floor); direct placement still has a point."]);
    expect(m.direct?.compass).not.toBeNull();
  });
});

describe("direct plot", () => {
  it("draws no marker for a hidden axis and says why", () => {
    const m = directPlotModel(dTest(hiddenD(), dAxis()), "Political Compass", ["economic", "social"], null, null, false);
    expect(m.compass).toBeNull();
    expect(m.notes).toEqual(["Direct placement has no point on the economic axis (below the evidence floor), so it has no marker."]);
    expect(m.summary).toBe("Economic: not enough evidence, social 2.5 (range 2.0 to 3.0)");
  });
  it("does not call a hidden axis thin", () => {
    const m = directPlotModel(dTest(hiddenD(), dAxis()), "Political Compass", ["economic", "social"], null, null, false);
    expect(m.thin).toBeNull();
  });
});

describe("compare plot", () => {
  const set = (test: SeriesInput["test"], direct?: DirectTestResult): SeriesInput => ({ id: 1, slot: 0, name: "A", test, direct, visible: true });

  it("draws no point for a hidden axis", () => {
    const m = compareModel([set(compass({ economic: hiddenAxis(), social: hiddenAxis() }))], "compass");
    expect(m.series[0]?.point).toBeNull();
    expect(m.series[0]?.noEvidence).toBe(true);
  });
  it("names what is missing when direct placement still has a point", () => {
    const m = compareModel([set(compass({ economic: hiddenAxis(), social: hiddenAxis() }), dTest(dAxis(), dAxis()))], "compass");
    const s = m.series[0]!;
    expect(s.point).toBeNull();
    expect(s.direct?.point).not.toBeNull();
    expect(s.noEvidence).toBe(false);
    expect(m.notes).toContain("A: no questionnaire point (economic and social axes below the evidence floor); direct placement still has a point");
    expect(m.notes.join(" ")).not.toContain("on either axis");
  });
  it("says neither method has a point when both are hidden", () => {
    const m = compareModel([set(compass({ economic: hiddenAxis(), social: axis() }), dTest(hiddenD(), dAxis()))], "compass");
    // The one-axis questionnaire set has no band now, so with no direct point either it has nothing drawn.
    expect(m.series[0]?.noEvidence).toBe(true);
    expect(m.series[0]?.missing.questionnaire).toBe("economic axis below the evidence floor");
    const both = compareModel([set(compass({ economic: hiddenAxis(), social: hiddenAxis() }), dTest(hiddenD(), hiddenD()))], "compass");
    expect(both.series[0]?.noEvidence).toBe(true);
    expect(both.notes).toContain(
      "A: no questionnaire point (economic and social axes below the evidence floor) and no direct placement point (economic and social axes below the evidence floor)",
    );
  });
});

describe("floor footnote", () => {
  it("explains the short label under a test panel that has a hidden axis", () => {
    const panel = renderTestPanel(hiddenEcon());
    const note = panel.querySelector(".floor-note");
    expect(note?.textContent).toContain("Below floor");
    expect(note?.textContent).toContain("no point");
  });
  it("sits right under the methods table, once, when only a direct axis is hidden", () => {
    const okQ = compass({ economic: axis({ mean: 1 }), social: axis({ mean: 2 }) });
    const r = withBoth(okQ, dTest(hiddenD(), dAxis()));
    const panel = renderTestPanel(okQ, { result: r, key: "compass" });
    const notes = panel.querySelectorAll(".floor-note");
    expect(notes).toHaveLength(1);
    expect(notes[0]?.previousElementSibling?.classList.contains("methods-panel")).toBe(true);
  });
  it("is absent in the methods layout when no axis in either method is hidden", () => {
    const okQ = compass({ economic: axis({ mean: 1 }), social: axis({ mean: 2 }) });
    const r = withBoth(okQ, dTest(dAxis(), dAxis()));
    expect(renderTestPanel(okQ, { result: r, key: "compass" }).querySelector(".floor-note")).toBeNull();
  });
  it("is absent when no axis is hidden", () => {
    const panel = renderTestPanel(compass({ economic: axis({ mean: 1 }), social: axis({ mean: 2 }) }));
    expect(panel.querySelector(".floor-note")).toBeNull();
  });
});

describe("tables", () => {
  it("shows a hidden axis in grey with its number and a floor label", () => {
    const panel = renderTestPanel(hiddenEcon());
    const cells = panel.querySelectorAll("table.axes tbody tr")[0]!.querySelectorAll("td");
    expect(cells[0]?.classList.contains("below-floor")).toBe(true);
    expect(cells[0]?.textContent).toContain("1.5");
    expect(cells[0]?.textContent).toContain("below floor");
    expect(cells[0]?.textContent).not.toContain("evidence floor");
    expect(cells[0]?.querySelector(".floor-label")?.getAttribute("title")).toBe("below the evidence floor");
    expect(cells[4]?.textContent).toBe("Not enough evidence");
    expect(panel.querySelectorAll('[data-mean][role="button"]')).toHaveLength(0);
  });
  it("greys the runs and the mean of a hidden axis in the run table", () => {
    const table = runTable(hiddenEcon())!;
    const first = table.querySelector("tbody tr")!.querySelectorAll("td")[0]!;
    expect(first.classList.contains("below-floor")).toBe(true);
    expect(first.textContent).toBe("-0.5");
    const mean = table.querySelector("tr.mean-row")!.querySelectorAll("td")[0]!;
    expect(mean.classList.contains("below-floor")).toBe(true);
    expect(mean.textContent).toContain("1.5");
    expect(mean.textContent).toContain("below floor");
    expect(table.querySelector("tr.mean-row")!.querySelectorAll("td")[1]?.classList.contains("below-floor")).toBe(false);
  });
});

const withBoth = (q: ReturnType<typeof compass>, d: DirectTestResult): ResultDict => ({
  schema: 3, source: null, model: "m", runs: 3, seed: 1, tests: { compass: q },
  methods: { direct: { model: "m", prompt_version: 1, batch_size: 1, calls: 1, seed: 1, passages: 30, tests: { compass: d }, samples: [] } },
});

describe("agreement", () => {
  it("is not_compared on an axis either method hides, and compares the other axis", () => {
    const r = withBoth(hiddenEcon(), dTest(dAxis(), dAxis({ mean: 2, range: [1, 3] })));
    const a = agreementFor(r, "compass")!;
    expect(a.axes).toEqual({ economic: "not_compared", social: "agree" });
    expect(a.sentence).toContain("cannot be compared");
    const d = agreementFor(withBoth(compass({ economic: axis({ mean: 2.5, range: [2, 3] }), social: axis({ mean: 2, range: [1, 3] }) }), dTest(hiddenD(), dAxis())), "compass")!;
    expect(d.axes["economic"]).toBe("not_compared");
  });
  it("shows the verdict and a reason in the methods panel", () => {
    const r = withBoth(hiddenEcon(), dTest(dAxis(), dAxis({ mean: 2, range: [1, 3] })));
    const panel = renderMethodsPanel(r, "compass");
    const verdict = panel.querySelector('[data-verdict="not_compared"]');
    expect(verdict?.textContent).toContain("Not compared");
    expect(panel.querySelector("tr.agreement-row")?.textContent).toContain("One method has no point on this axis");
  });
  it("greys a hidden axis in the methods table", () => {
    const r = withBoth(hiddenEcon(), dTest(hiddenD(), dAxis()));
    const panel = renderMethodsPanel(r, "compass");
    const q = panel.querySelector('tr[data-method="questionnaire"] td')!;
    expect(q.classList.contains("below-floor")).toBe(true);
    expect(q.textContent).toContain("1.5");
    expect(q.textContent).toContain("below floor");
    expect(q.textContent).toContain("range");
    const d = panel.querySelector('tr[data-method="direct"] td')!;
    expect(d.classList.contains("below-floor")).toBe(true);
  });
});

describe("compare tables", () => {
  it("shows a hidden axis in grey with its number, runs and a floor label", async () => {
    const { createCompare } = await import("../../src/ui/compare");
    const { createCompareStore } = await import("../../src/ui/compareStore");
    const { document } = parseHTML('<!doctype html><html><body><div id="root"></div></body></html>');
    (globalThis as unknown as { document: Document }).document = document as unknown as Document;
    const root = document.getElementById("root") as unknown as HTMLElement;
    const store = createCompareStore();
    const r: ResultDict = {
      schema: 3, source: null, model: "m", runs: 3, seed: 1,
      tests: { compass: hiddenEcon() },
      methods: { direct: { model: "m", prompt_version: 1, batch_size: 1, calls: 1, seed: 1, passages: 30, tests: { compass: dTest(hiddenD(), dAxis()) }, samples: [] } },
    };
    store.add("odd", r);
    createCompare(root, { store, saveFile: () => undefined });
    const q = root.querySelector("tr[data-method='questionnaire'] td.below-floor");
    expect(q?.textContent).toContain("1.5");
    expect(q?.textContent).toContain("below floor");
    const note = root.querySelector(".floor-note");
    expect(note?.textContent).toContain("Below floor");
    expect(note?.textContent).toContain("20%");
    expect(note?.textContent).toContain("8 passages");
    const runs = root.querySelector("tr[data-method='questionnaire'] td.runs-cell");
    expect(runs?.classList.contains("below-floor")).toBe(true);
    expect(runs?.textContent).toBe("-0.5, 0.0, 0.5");
    const d = root.querySelector("tr[data-method='direct'] td.below-floor");
    expect(d?.textContent).toContain("2.5");
    expect(root.querySelector("tr[data-method='direct']")?.textContent).toContain("Not enough evidence");
  });
});

describe("compare strip", () => {
  it("puts no marker on the progressive strip for a hidden axis", () => {
    const test = compass({ economic: axis(), social: axis(), progressive: hiddenAxis() });
    const m = compareModel([{ id: 1, slot: 0, name: "A", test, visible: true }], "sapply");
    expect(m.series[0]?.strip).toBeNull();
    expect(m.strip?.missing).toHaveLength(1);
  });
});

describe("compare footnote", () => {
  it("is absent when no set has a hidden axis, and present for a hidden direct axis alone", async () => {
    const { parseHTML } = await import("linkedom");
    const { createCompare } = await import("../../src/ui/compare");
    const { createCompareStore } = await import("../../src/ui/compareStore");
    const { document } = parseHTML('<!doctype html><html><body><div id="root"></div></body></html>');
    (globalThis as unknown as { document: Document }).document = document as unknown as Document;
    const run = (q: ReturnType<typeof compass>, d: DirectTestResult): Element | null => {
      const root = document.getElementById("root") as unknown as HTMLElement;
      root.textContent = "";
      const store = createCompareStore();
      store.add("a", withBoth(q, d));
      createCompare(root, { store, saveFile: () => undefined });
      return root.querySelector(".floor-note");
    };
    const okQ = compass({ economic: axis({ mean: 1 }), social: axis({ mean: 2 }) });
    expect(run(okQ, dTest(dAxis(), dAxis()))).toBeNull();
    expect(run(okQ, dTest(hiddenD(), dAxis()))).not.toBeNull();
  });
});

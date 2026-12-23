import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { renderResults, renderTestPanel } from "../../src/ui/results";
import { maoResult } from "./methodsFixture";

const { document } = parseHTML("<!doctype html><html><body></body></html>");
(globalThis as unknown as { document: Document }).document = document as unknown as Document;

const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const change = (el: Element) => el.dispatchEvent(new (el.ownerDocument.defaultView as unknown as { Event: typeof Event }).Event("change", { bubbles: true }));
const opts = { tab: "compass", onTab: () => {}, onDownload: () => {} };
const marks = (el: Element) => Array.from(el.querySelectorAll('[role="button"][data-method]')).map((e) => e.getAttribute("data-method"));

describe("renderResults with both methods", () => {
  const view = () => renderResults(maoResult(), opts);

  it("shows the toggle, the plot with both markers, and the methods panel", () => {
    const el = view();
    expect(el.querySelectorAll(".methods-seg")).toHaveLength(1);
    expect(marks(el)).toEqual(["questionnaire", "direct"]);
    expect(el.querySelectorAll(".methods-panel table.methods-table")).toHaveLength(1);
  });

  it("puts the toggle above the plot", () => {
    const el = view();
    const toggle = el.querySelector(".methods-ctl") as Element;
    const plot = el.querySelector(".plot-holder") as Element;
    expect(toggle.compareDocumentPosition(plot) & 4).toBeTruthy();
  });

  it("summarises both methods under the heading", () => {
    expect(text(view().querySelector(".panel .summary"))).toBe(
      "Questionnaire: economic -2.8 (range -5.1 to -0.6), social 0.5 (range -2.7 to 3.8). Direct placement: economic -7.1 (range -7.2 to -7.0), social 3.2 (range 3.1 to 3.4).",
    );
  });

  it("explains solid and cut-out in a legend with a glyph for each", () => {
    const el = view();
    expect(Array.from(el.querySelectorAll(".legend-methods li")).map(text)).toEqual([
      "Questionnaire: solid marker",
      "Direct placement: marker with a cut-out centre",
      "A line joins the two results for one text",
    ]);
    expect(text(el.querySelector(".legend"))).toContain("Solid marker: questionnaire.");
  });

  it("the Direct choice draws only the direct marker and marks the panel", () => {
    const el = view();
    const radio = el.querySelector('input[value="direct"]') as HTMLInputElement;
    radio.checked = true;
    change(radio);
    expect(marks(el)).toEqual(["direct"]);
    expect(el.querySelector(".methods-panel")?.getAttribute("data-methods")).toBe("direct");
  });

  it("the Questionnaire choice draws only the questionnaire marker, and Both brings the pair back", () => {
    const el = view();
    const q = el.querySelector('input[value="questionnaire"]') as HTMLInputElement;
    q.checked = true;
    change(q);
    expect(marks(el)).toEqual(["questionnaire"]);
    const b = el.querySelector('input[value="both"]') as HTMLInputElement;
    b.checked = true;
    change(b);
    expect(marks(el)).toEqual(["questionnaire", "direct"]);
  });

  it("keeps the questionnaire's own tables and notice", () => {
    const el = view();
    expect(el.querySelectorAll("table.axes")).toHaveLength(1);
    expect(el.querySelectorAll("table.runs")).toHaveLength(1);
  });

  it("shows each tab's own methods panel", () => {
    const el = renderResults(maoResult(), { ...opts, tab: "sapply" });
    expect(text(el.querySelector(".methods-table caption"))).toBe("SapplyValues: scores from -10 to 10");
    expect(Array.from(el.querySelectorAll("table.methods-table thead th")).map(text)).toEqual(["Method", "Economic", "Social", "Progressive"]);
  });

  it("notes an axis direct placement could not score, in text, under the plot", () => {
    const r = maoResult();
    Object.assign(r.methods!.direct!.tests["compass"]!.axes["economic"]!, { mean: null, range: null, not_enough_evidence: true, n_scored: 0 });
    const el = renderResults(r, opts);
    expect(marks(el)).toEqual(["questionnaire"]);
    expect(text(el.querySelector(".plot-method-note"))).toBe("Direct placement has no score on the economic axis, so it has no marker.");
    expect(text(el.querySelector(".verdict"))).toBe("Not compared");
  });
});

describe("results without a direct block", () => {
  it("render as before: no toggle, no panel, no legend list", () => {
    const r = maoResult();
    delete r.methods;
    r.schema = 2;
    const el = renderResults(r, opts);
    expect(el.querySelector(".methods-ctl")).toBeNull();
    expect(el.querySelector(".methods-panel")).toBeNull();
    expect(el.querySelector(".legend-methods")).toBeNull();
    expect(marks(el)).toEqual(["questionnaire"]);
    expect(text(el.querySelector(".summary"))).toBe("Economic -2.8 (range -5.1 to -0.6), social 0.5 (range -2.7 to 3.8)");
  });

  it("renderTestPanel with no context is the plain panel", () => {
    expect(renderTestPanel(maoResult().tests["compass"]!).querySelector(".methods-ctl")).toBeNull();
  });

  it("a direct block without this test shows no toggle", () => {
    const r = maoResult();
    delete r.methods?.direct?.tests["compass"];
    expect(renderResults(r, opts).querySelector(".methods-ctl")).toBeNull();
  });
});

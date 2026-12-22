import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import type { ResultDict } from "../../src/scoring/aggregate";
import { SAME_MODEL_NOTE } from "../../src/scoring/agreement";
import { renderMethodToggle, renderMethodsPanel } from "../../src/ui/methods";
import { maoResult, mussoliniResult } from "./methodsFixture";

const { document } = parseHTML("<!doctype html><html><body></body></html>");
(globalThis as unknown as { document: Document }).document = document as unknown as Document;

const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const row = (panel: Element, method: string) => panel.querySelector(`tr[data-method="${method}"]`) as Element;

describe("renderMethodsPanel", () => {
  const panel = () => renderMethodsPanel(maoResult(), "compass");

  it("has a heading, a captioned table, and a header with the method and each axis", () => {
    const p = panel();
    expect(text(p.querySelector("h3"))).toBe("Methods: questionnaire and direct placement");
    expect(text(p.querySelector("caption"))).toBe("Political Compass: scores from -10 to 10");
    expect(Array.from(p.querySelectorAll("table.methods-table thead th")).map(text)).toEqual(["Method", "Economic", "Social"]);
  });

  it("gives the questionnaire row its score, range and evidence share, and notes thin evidence", () => {
    const r = row(panel(), "questionnaire");
    const cells = Array.from(r.querySelectorAll("td")).map(text);
    expect(text(r.querySelector("th"))).toBe("Questionnaire");
    expect(cells[0]).toBe("-2.8 range -5.1 to -0.6 evidence 51%");
    expect(cells[1]).toBe("0.5 range -2.7 to 3.8 evidence 38%, thin");
  });

  it("gives the direct row its score, range and the passages scored", () => {
    const r = row(panel(), "direct");
    const cells = Array.from(r.querySelectorAll("td")).map(text);
    expect(text(r.querySelector("th"))).toBe("Direct placement");
    expect(cells[0]).toBe("-7.1 range -7.2 to -7.0 92 of 385 passages");
    expect(cells[1]).toBe("3.2 range 3.1 to 3.4 154 of 385 passages");
  });

  it("notes thin direct evidence next to the passage count", () => {
    const r = maoResult();
    Object.assign(r.methods!.direct!.tests["compass"]!.axes["social"]!, { thin: true, n_scored: 12 });
    expect(text(row(renderMethodsPanel(r, "compass"), "direct").querySelectorAll("td")[1])).toContain("12 of 385 passages, thin");
  });

  it("says not enough evidence, with no number, for a method without a score", () => {
    const r = maoResult();
    Object.assign(r.methods!.direct!.tests["compass"]!.axes["economic"]!, { mean: null, range: null, not_enough_evidence: true, n_scored: 0 });
    const cell = row(renderMethodsPanel(r, "compass"), "direct").querySelectorAll("td")[0];
    expect(text(cell)).toBe("not enough evidence 0 of 385 passages");
  });

  it("shows each axis verdict as an icon and text, with a one-line reason", () => {
    const badges = Array.from(panel().querySelectorAll(".verdict"));
    expect(badges.map(text)).toEqual(["Mixed", "Agree"]);
    for (const b of badges) {
      expect(b.querySelector("svg")).not.toBeNull();
      expect(b.getAttribute("data-verdict")).toMatch(/mixed|agree/);
    }
    const reasons = Array.from(panel().querySelectorAll(".verdict-reason")).map(text);
    expect(reasons).toEqual(["Same side, ranges do not overlap.", "Same side, ranges overlap."]);
  });

  it("uses a different icon for each verdict", () => {
    const r = maoResult();
    Object.assign(r.methods!.direct!.tests["compass"]!.axes["economic"]!, { mean: 4, range: [3, 5] });
    const icons = Array.from(renderMethodsPanel(r, "compass").querySelectorAll(".verdict")).map((b) => b.querySelector("svg")?.outerHTML);
    expect(text(renderMethodsPanel(r, "compass").querySelectorAll(".verdict")[0])).toBe("Disagree");
    expect(new Set(icons).size).toBe(2);
  });

  it("states the quadrant sentence and the same-model note", () => {
    const p = panel();
    expect(text(p.querySelector(".quadrant-sentence"))).toBe("Both methods place this text in the authoritarian left quadrant.");
    expect(text(p.querySelector(".methods-note"))).toBe(SAME_MODEL_NOTE);
  });

  it("says the methods do not fully line up when an axis is mixed", () => {
    expect(text(panel().querySelector(".methods-differ"))).toBe(
      "The methods do not fully line up on the economic axis. The questionnaire's reasons and direct placement's most extreme sentences show where.",
    );
  });

  it("says the methods read the text differently when an axis disagrees", () => {
    const r = maoResult();
    Object.assign(r.methods!.direct!.tests["compass"]!.axes["economic"]!, { mean: 4, range: [3, 5] });
    expect(text(renderMethodsPanel(r, "compass").querySelector(".methods-differ"))).toContain("The methods read this text differently on the economic axis.");
  });

  it("has no differ line when every axis agrees", () => {
    const r = mussoliniResult();
    Object.assign(r.methods!.direct!.tests["compass"]!.axes["economic"]!, { mean: 0.7, range: [0.6, 0.8] });
    expect(renderMethodsPanel(r, "compass").querySelector(".methods-differ")).toBeNull();
  });

  it("tags rows and the panel with the method so the toggle can hide a row", () => {
    const p = renderMethodsPanel(maoResult(), "compass", "direct");
    expect(p.getAttribute("data-methods")).toBe("direct");
    expect(p.querySelectorAll("tr[data-method]")).toHaveLength(2);
  });

  it("returns an empty element when the result has no direct block", () => {
    const r = maoResult();
    delete r.methods;
    expect(renderMethodsPanel(r, "compass").children).toHaveLength(0);
  });

  it("gives every cell a data-label for the stacked phone layout", () => {
    for (const td of Array.from(panel().querySelectorAll("table.methods-table tbody td"))) expect(td.getAttribute("data-label")).toBeTruthy();
  });
});

describe("most extreme sentences", () => {
  it("is a collapsed disclosure with the highest and lowest sentences per axis, on the -10 to 10 scale", () => {
    const d = renderMethodsPanel(maoResult(), "compass").querySelector("details.extreme") as Element;
    expect(d).not.toBeNull();
    expect(d.hasAttribute("open")).toBe(false);
    expect(text(d.querySelector("summary"))).toBe("Most extreme sentences");
    const rows = Array.from(d.querySelectorAll("tbody tr")).map((r) => Array.from(r.children).map(text));
    expect(rows).toContainEqual(["highest", "The state holds dictatorship over the reactionaries.", "7.4"]);
    expect(rows).toContainEqual(["lowest", "Rights of speech and assembly belong to the people.", "-1.2"]);
    expect(rows).toContainEqual(["highest", "Prices must be left to the market.", "6.2"]);
    expect(rows).toContainEqual(["lowest", "All land and factories pass into common ownership.", "-7.6"]);
  });

  it("names the axis for each group", () => {
    const d = renderMethodsPanel(maoResult(), "compass").querySelector("details.extreme") as Element;
    expect(Array.from(d.querySelectorAll("h4")).map(text)).toEqual(["Economic axis", "Social axis"]);
  });

  it("keeps sentence text as text, never as markup", () => {
    const r = maoResult();
    r.methods!.direct!.samples.push({ prompt: "authority", id: 99, text: '<img src=x onerror="alert(1)"><script>1</script>', score: 99 });
    const p = renderMethodsPanel(r, "compass");
    expect(p.querySelector("img")).toBeNull();
    expect(p.querySelector("script")).toBeNull();
    expect(text(p.querySelector("details.extreme"))).toContain('<img src=x onerror="alert(1)">');
  });

  it("says so when the file carries no sentences", () => {
    const r = maoResult();
    r.methods!.direct!.samples = [];
    expect(text(renderMethodsPanel(r, "compass").querySelector("details.extreme"))).toContain("This result file has no saved sentences.");
  });
});

describe("renderMethodToggle", () => {
  it("is a radio group of Both, Questionnaire and Direct with the current one checked", () => {
    const t = renderMethodToggle("direct", () => {});
    const radios = Array.from(t.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
    expect(radios.map((r) => r.value)).toEqual(["both", "questionnaire", "direct"]);
    expect(radios.map((r) => Boolean(r.hasAttribute("checked") || r.checked))).toEqual([false, false, true]);
    expect(Array.from(t.querySelectorAll("label")).map(text)).toEqual(["Both", "Questionnaire", "Direct"]);
    expect(text(t.querySelector("legend"))).toBe("Methods");
    expect(new Set(radios.map((r) => r.name)).size).toBe(1);
  });

  it("calls back with the chosen view", () => {
    const seen: string[] = [];
    const t = renderMethodToggle("both", (v) => seen.push(v));
    const q = t.querySelector('input[value="questionnaire"]') as HTMLInputElement;
    q.checked = true;
    q.dispatchEvent(new (document.defaultView as unknown as { Event: typeof Event }).Event("change", { bubbles: true }));
    expect(seen).toEqual(["questionnaire"]);
  });
});

describe("panel input checks", () => {
  it("does not throw on a result whose direct block lacks the test", () => {
    const r: ResultDict = maoResult();
    delete r.methods?.direct?.tests["compass"];
    expect(() => renderMethodsPanel(r, "compass")).not.toThrow();
  });
});

import { parseHTML } from "linkedom";
import { beforeEach, describe, expect, it } from "vitest";
import type { ResultDict, TestResult } from "../../src/scoring/aggregate";
import { renderResults, renderTestPanel } from "../../src/ui/results";
import { summarize } from "../../src/ui/summary";
import { axis, compass, KEY, nullAxis } from "./fixtures";

beforeEach(() => {
  const { document } = parseHTML("<!doctype html><html><body></body></html>");
  (globalThis as unknown as { document: Document }).document = document as unknown as Document;
});

function thinTest(): TestResult {
  return compass(
    {
      economic: axis({ mean: -3.2, range: [-5.1, -1.3], per_run: [-3, -3.4, -3.2] }),
      social: axis({ mean: 4.1, range: [1, 7], per_run: [4], thin: true, low_confidence: true, evidence_share: 0.2 }),
    },
    {
      low_confidence: true,
      reasons: ["Political Compass, social axis: thin evidence. Only 20% of the propositions have a stated or implied basis (the minimum is 40%)."],
      quotes_unverified: 2,
      propositions: [
        {
          id: 0,
          text: "The government should own the railways.",
          counts: { strongly_agree: 0, agree: 2, disagree: 1, strongly_disagree: 0 },
          basis_counts: { stated: 2, implied: 1, not_addressed: 0 },
          guessed: { strongly_agree: 0, agree: 0, disagree: 0, strongly_disagree: 0 },
          modal: "agree",
          quote: "the railways belong to the public",
        },
        {
          id: 1,
          text: "Nobody has a view on this.",
          counts: { strongly_agree: 0, agree: 0, disagree: 0, strongly_disagree: 0 },
          basis_counts: { stated: 0, implied: 0, not_addressed: 3 },
          guessed: { strongly_agree: 0, agree: 1, disagree: 0, strongly_disagree: 0 },
          modal: null,
          quote: null,
        },
      ],
    },
  );
}

function result(source: string | null = "essay.txt"): ResultDict {
  return {
    schema: 2,
    source,
    model: "anthropic / claude-sonnet-5-5",
    runs: 3,
    seed: 7,
    tests: { compass: thinTest(), sapply: compass({ economic: axis(), social: axis(), progressive: nullAxis() }, { name: "SapplyValues" }) },
  };
}

describe("renderTestPanel", () => {
  it("has a summary line, a labelled plot, a table with one row per axis and a notice", () => {
    const t = thinTest();
    const panel = renderTestPanel(t);
    expect(panel.querySelector(".summary")?.textContent).toBe(summarize(t));
    const svg = panel.querySelector("svg");
    expect(svg?.getAttribute("role")).toBe("group");
    expect(svg?.getAttribute("aria-label")).toBe(`Political Compass. ${summarize(t)}`);
    expect(panel.querySelector("[role='button']")?.getAttribute("aria-label")).toContain("Thin evidence on the social axis (20%)");
    expect(panel.querySelector(".plot-hint")?.textContent).toBe("Select a marker to see its runs");
    expect(panel.querySelectorAll(".cloud-box, .cloud-run")).toHaveLength(0);
    const rows = panel.querySelectorAll("table.axes tbody tr");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("-3.2");
    expect(rows[1]?.textContent).toContain("Thin evidence");
    const notice = panel.querySelector(".notice");
    expect(notice?.textContent).toContain("thin evidence");
    expect(panel.querySelector(".legend")?.textContent).toContain("thin");
  });
  it("says not enough evidence in the table for a null axis, with no point drawn", () => {
    const t = compass({ economic: nullAxis(), social: axis({ mean: 2, range: [1, 3] }) });
    const panel = renderTestPanel(t);
    expect(panel.querySelector("table.axes")?.textContent).toContain("not enough evidence");
    expect(panel.querySelectorAll("circle.plot-point")).toHaveLength(0);
    expect(panel.querySelector(".plot-band")).toBeNull();
    expect(panel.querySelector(".plot-note")).toBeNull();
  });
  it("shows no notice when the result is confident", () => {
    const t = compass({ economic: axis(), social: axis() });
    expect(renderTestPanel(t).querySelector(".notice")).toBeNull();
  });
  it("lists propositions in a disclosure and notes unverified quotes", () => {
    const panel = renderTestPanel(thinTest());
    const details = panel.querySelector("details");
    expect(details?.querySelector("summary")?.textContent).toBe("Answers by proposition");
    const rows = details?.querySelectorAll("tbody tr");
    expect(rows).toHaveLength(2);
    expect(rows?.[0]?.textContent).toContain("Agree");
    expect(rows?.[0]?.textContent).toContain("the railways belong to the public");
    expect(details?.textContent).toContain("2 answers were set to not addressed");
  });
});

describe("renderResults", () => {
  it("makes a focusable heading and shows Political Compass first", () => {
    const el = renderResults(result(), { tab: "compass", onTab: () => {}, onDownload: () => {} });
    const heading = el.querySelector("h2");
    expect(heading?.getAttribute("tabindex")).toBe("-1");
    const tabs = [...el.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(["Political Compass", "SapplyValues"]);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
    expect(el.querySelector('[role="tabpanel"] h3')?.textContent).toBe("Political Compass");
  });
  it("shows the demo badge only for demo sources", () => {
    const demo = renderResults(result("Demo data, not a model run"), { tab: "compass", onTab: () => {}, onDownload: () => {} });
    expect(demo.querySelector(".badge")?.textContent).toBe("Demo data");
    const real = renderResults(result(), { tab: "compass", onTab: () => {}, onDownload: () => {} });
    expect(real.querySelector(".badge")).toBeNull();
  });
  it("never contains a key", () => {
    const el = renderResults(result(), { tab: "sapply", onTab: () => {}, onDownload: () => {} });
    expect(el.outerHTML).not.toContain(KEY);
    expect(el.querySelector('[role="tabpanel"] h3')?.textContent).toBe("SapplyValues");
  });
  it("calls onTab when a tab is clicked", () => {
    let picked = "";
    const el = renderResults(result(), { tab: "compass", onTab: (k) => (picked = k), onDownload: () => {} });
    (el.querySelectorAll('[role="tab"]')[1] as HTMLElement).click();
    expect(picked).toBe("sapply");
  });
});

describe("run table", () => {
  it("lists every run score, numbered like the dots in the plot, then the mean", () => {
    const panel = renderTestPanel(thinTest());
    const table = panel.querySelector("table.runs")!;
    const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(heads).toEqual(["Run", "Economic", "Social"]);
    const rows = [...table.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent));
    expect(rows).toEqual([
      ["Run 1", "-3.0", "4.0"],
      ["Run 2", "-3.4", "none"],
      ["Run 3", "-3.2", "none"],
      ["Mean", "-3.2", "4.1"],
    ]);
  });
  it("has a real table role and a caption that names the dots", () => {
    const table = renderTestPanel(thinTest()).querySelector("table.runs")!;
    expect(table.getAttribute("role")).toBe("table");
    expect(table.querySelector("caption")?.textContent).toContain("dots");
  });
  it("shows none for an axis with no evidence", () => {
    const t = compass({ economic: axis({ per_run: [1, 2] }), social: nullAxis() });
    const row = renderTestPanel(t).querySelector("table.runs tbody tr")!;
    expect([...row.children].map((c) => c.textContent)).toEqual(["Run 1", "1.0", "none"]);
  });
});

describe("axis table as stacked blocks on phones", () => {
  it("labels every data cell so CSS can stack it, and keeps real table roles", () => {
    const panel = renderTestPanel(compass({ economic: axis(), social: axis() }));
    const table = panel.querySelector("table.axes")!;
    expect(table.getAttribute("role")).toBe("table");
    const row = table.querySelector("tbody tr")!;
    expect(row.getAttribute("role")).toBe("row");
    const labels = [...row.querySelectorAll("td")].map((td) => td.getAttribute("data-label"));
    expect(labels).toEqual(["Point", "Range", "Spread across runs", "Evidence share", "Status"]);
    expect(row.querySelector("th")!.getAttribute("role")).toBe("rowheader");
  });
});

describe("add to comparison button", () => {
  const base = { tab: "compass", onTab: () => {}, onDownload: () => {} };
  const addButton = (el: HTMLElement) => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Add to comparison") as HTMLButtonElement | undefined;

  it("is absent when the page has no comparison", () => {
    expect(addButton(renderResults(result(), base))).toBeUndefined();
  });
  it("calls add and shows the message without redrawing the results", () => {
    let calls = 0;
    const el = renderResults(result(), { ...base, compare: { isFull: () => false, add: () => (calls++, { ok: true, message: "Added to the comparison as Essay." }) } });
    const btn = addButton(el)!;
    btn.click();
    expect(calls).toBe(1);
    expect(el.querySelector(".compare-note")?.textContent).toBe("Added to the comparison as Essay.");
    expect(el.querySelector(".compare-note")?.getAttribute("role")).toBe("status");
    expect(addButton(el)).toBe(btn);
  });
  it("is disabled with a reason when the comparison is full", () => {
    const el = renderResults(result(), { ...base, compare: { isFull: () => true, add: () => ({ ok: false, message: "" }) } });
    expect(addButton(el)?.hasAttribute("disabled")).toBe(true);
    expect(el.querySelector(".compare-note")?.textContent).toMatch(/full/i);
  });
  it("shows a failure message and turns the button off once the cap is reached", () => {
    let full = false;
    const el = renderResults(result(), { ...base, compare: { isFull: () => full, add: () => ((full = true), { ok: true, message: "Added to the comparison as X. It is now full." }) } });
    addButton(el)!.click();
    expect(addButton(el)?.hasAttribute("disabled")).toBe(true);
  });
  it("follows the store: enabled again and the full note gone once a set is removed", () => {
    let full = true;
    const listeners = new Set<() => void>();
    const cmp = { isFull: () => full, add: () => ({ ok: true, message: "" }), subscribe: (l: () => void) => (listeners.add(l), () => void listeners.delete(l)) };
    const el = renderResults(result(), { ...base, compare: cmp });
    expect(addButton(el)?.hasAttribute("disabled")).toBe(true);
    expect(el.querySelector(".compare-note")?.textContent).toMatch(/full/i);
    full = false;
    for (const l of listeners) l();
    expect(addButton(el)?.hasAttribute("disabled")).toBe(false);
    expect(el.querySelector(".compare-note")?.textContent).toBe("");
    full = true;
    for (const l of listeners) l();
    expect(addButton(el)?.hasAttribute("disabled")).toBe(true);
    expect(el.querySelector(".compare-note")?.textContent).toMatch(/full/i);
  });
});

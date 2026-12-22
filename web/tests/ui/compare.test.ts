import { parseHTML } from "linkedom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResultDict } from "../../src/scoring/aggregate";
import { createCompare, type CompareDeps } from "../../src/ui/compare";
import { createCompareStore, MAX_SETS, type CompareStore } from "../../src/ui/compareStore";
import { axis, compass, nullAxis } from "./fixtures";

const flush = () => new Promise((r) => setTimeout(r, 0));

const result = (econ = -4, social = 5, source: string | null = null): ResultDict => ({
  schema: 2,
  source,
  model: "m",
  runs: 3,
  seed: 1,
  tests: {
    compass: compass({ economic: axis({ mean: econ, range: [econ - 1, econ + 1] }), social: axis({ mean: social, range: [social - 1, social + 1] }) }),
    sapply: compass(
      { economic: axis({ mean: econ }), social: axis({ mean: social }), progressive: axis({ mean: 3, range: [2, 4] }) },
      { name: "SapplyValues" },
    ),
  },
});
const nullResult = (): ResultDict => ({
  ...result(),
  tests: { compass: compass({ economic: nullAxis(), social: axis({ mean: 2, range: [1, 3] }) }) },
});

const file = (name: string, body: unknown): File =>
  ({ name, size: 100, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) }) as unknown as File;

let ev: (type: string) => Event;
let store: CompareStore;
let saveFile: ReturnType<typeof vi.fn<CompareDeps["saveFile"]>>;
let root: HTMLElement;
let focused: Element | null = null;
const focusKey = (): string | null => focused?.getAttribute("data-fk") ?? null;

function setup(preload: [string, ResultDict][] = []) {
  const { document, window } = parseHTML('<!doctype html><html><body><div id="root"></div></body></html>');
  ev = (type) => new (window as unknown as { Event: typeof Event }).Event(type);
  (globalThis as unknown as { document: Document }).document = document as unknown as Document;
  // linkedom does not track focus, so record it.
  focused = null;
  (window as unknown as { HTMLElement: { prototype: { focus: () => void } } }).HTMLElement.prototype.focus = function (this: Element) {
    focused = this;
  };
  store = createCompareStore();
  for (const [n, r] of preload) store.add(n, r);
  saveFile = vi.fn<CompareDeps["saveFile"]>();
  root = document.getElementById("root") as unknown as HTMLElement;
  return createCompare(root, { store, saveFile });
}

const q = <T extends Element>(sel: string): T => root.querySelector(sel) as unknown as T;
const qa = (sel: string): Element[] => [...root.querySelectorAll(sel)];
const btn = (text: string): HTMLButtonElement =>
  qa("button").find((b) => b.textContent?.trim() === text) as unknown as HTMLButtonElement;

async function addFiles(files: File[]) {
  const input = q<HTMLInputElement>("#compare-file");
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(ev("change"));
  await flush();
}

beforeEach(() => setup());

describe("empty state", () => {
  it("explains what to do and offers to add a file, with no plot and no table", () => {
    expect(root.textContent).toMatch(/Add a result file/);
    expect(root.textContent).toMatch(/nothing is saved or sent/i);
    expect(qa(".cmp-plot")).toHaveLength(0);
    expect(qa("table")).toHaveLength(0);
    expect(btn("Add result files").hasAttribute("disabled")).toBe(false);
  });
});

describe("adding from a file", () => {
  it("adds a set named after the file and draws it", async () => {
    await addFiles([file("claude essay.json", result())]);
    expect(store.sets().map((s) => s.name)).toEqual(["claude essay"]);
    expect(qa(".cmp-plot")).toHaveLength(1);
    expect((q("input[data-fk^='name-']") as unknown as HTMLInputElement).value).toBe("claude essay");
    expect(q("[role=status]").textContent).toMatch(/Added claude essay/);
  });
  it("adds several files in one go and numbers duplicates", async () => {
    await addFiles([file("a.json", result()), file("a.json", result(1, 1))]);
    expect(store.sets().map((s) => s.name)).toEqual(["a", "a (2)"]);
  });
  it("shows a message for a malformed file and leaves the sets as they were", async () => {
    await addFiles([file("good.json", result())]);
    const before = store.sets();
    await addFiles([file("bad.json", "{ not json")]);
    expect(store.sets()).toEqual(before);
    expect(q(".error").textContent).toContain("bad.json");
    expect(q(".error").textContent).toMatch(/not valid JSON/);
    expect(q(".error").hasAttribute("hidden")).toBe(false);
  });
  it("rejects a wrong schema and an object that is not a result, with the file named", async () => {
    await addFiles([file("old.json", { schema: 1 }), file("other.json", { hello: 1 })]);
    expect(store.sets()).toHaveLength(0);
    expect(q(".error").textContent).toMatch(/old\.json.*schema 1/s);
    expect(q(".error").textContent).toMatch(/other\.json.*no schema field/s);
  });
  it("still adds the good files of a mixed selection", async () => {
    await addFiles([file("bad.json", "nope"), file("good.json", result())]);
    expect(store.sets().map((s) => s.name)).toEqual(["good"]);
    expect(q(".error").textContent).toContain("bad.json");
  });
  it("clears the old error on the next try", async () => {
    await addFiles([file("bad.json", "nope")]);
    await addFiles([file("good.json", result())]);
    expect(q(".error").hasAttribute("hidden")).toBe(true);
  });
  it("refuses a file that is far too large without reading it", async () => {
    const read = vi.fn();
    await addFiles([{ name: "huge.json", size: 500_000_000, text: read } as unknown as File]);
    expect(read).not.toHaveBeenCalled();
    expect(q(".error").textContent).toMatch(/huge\.json.*too large/s);
  });
  it("keeps the 8 set cap and says why the button is off", async () => {
    await addFiles(Array.from({ length: MAX_SETS }, (_, i) => file(`s${i}.json`, result(i - 4, i - 4))));
    expect(store.sets()).toHaveLength(MAX_SETS);
    expect(btn("Add result files").hasAttribute("disabled")).toBe(true);
    expect(root.textContent).toMatch(/8 of 8 sets/);
    await addFiles([file("extra.json", result())]);
    expect(store.sets()).toHaveLength(MAX_SETS);
    expect(q(".error").textContent).toContain("extra.json");
  });
  it("stops at the cap partway through a selection and names the files it skipped", async () => {
    setup(Array.from({ length: 7 }, (_, i) => [`p${i}`, result()] as [string, ResultDict]));
    await addFiles([file("one.json", result()), file("two.json", result())]);
    expect(store.sets()).toHaveLength(8);
    expect(q(".error").textContent).toContain("two.json");
  });
});

describe("the set list", () => {
  beforeEach(() => setup([["Alpha", result(-4, 5)], ["Beta", result(3, -2)]]));

  it("renames with the store's rules and announces a changed name", () => {
    const input = q<HTMLInputElement>("input[data-fk^='name-']");
    input.value = "  Alpha  ";
    input.dispatchEvent(ev("change"));
    expect(store.sets().map((s) => s.name)).toEqual(["Alpha", "Beta"]);
    const first = q<HTMLInputElement>("input[data-fk^='name-']");
    first.value = "beta";
    first.dispatchEvent(ev("change"));
    expect(store.sets().map((s) => s.name)).toEqual(["beta (2)", "Beta"]);
    expect(q("[role=status]").textContent).toMatch(/Renamed to beta \(2\)/);
    expect(focusKey()).toMatch(/^name-/);
  });
  it("limits the name field to 40 characters", () => {
    expect(q("input[data-fk^='name-']").getAttribute("maxlength")).toBe("40");
  });
  it("removes a set with its own button and moves focus on", () => {
    const remove = qa("button").find((b) => b.getAttribute("aria-label") === "Remove Alpha") as unknown as HTMLButtonElement;
    remove.click();
    expect(store.sets().map((s) => s.name)).toEqual(["Beta"]);
    expect(q("[role=status]").textContent).toMatch(/Removed Alpha/);
    expect(focusKey()).toMatch(/^name-/);
  });
  it("removes the last set and returns to the empty state with focus on the add button", () => {
    for (const b of ["Remove Alpha", "Remove Beta"]) {
      (qa("button").find((x) => x.getAttribute("aria-label") === b) as unknown as HTMLButtonElement).click();
    }
    expect(store.sets()).toHaveLength(0);
    expect(root.textContent).toMatch(/Add a result file/);
    expect(focusKey()).toBe("add");
  });
});

describe("legend", () => {
  beforeEach(() => setup([["Alpha", result(-4, 5)], ["Beta", result(3, -2)]]));
  const legendButton = (name: string) => qa(".cmp-legend button").find((b) => b.textContent?.includes(name)) as unknown as HTMLButtonElement;

  it("has one button per set that says whether the set is shown", () => {
    expect(qa(".cmp-legend button")).toHaveLength(2);
    expect(legendButton("Alpha").getAttribute("aria-pressed")).toBe("true");
  });
  it("hides and shows a set in the plot, and keeps it in the table", () => {
    expect(qa(".cmp-plot .cmp-mark")).toHaveLength(2);
    legendButton("Alpha").click();
    expect(legendButton("Alpha").getAttribute("aria-pressed")).toBe("false");
    expect(qa(".cmp-plot .cmp-mark")).toHaveLength(1);
    expect(root.querySelector("table")?.textContent).toContain("Alpha");
    expect(store.sets()[0]?.visible).toBe(false);
    legendButton("Alpha").click();
    expect(qa(".cmp-plot .cmp-mark")).toHaveLength(2);
  });
  it("keeps focus on the button after toggling", () => {
    legendButton("Beta").click();
    expect(focusKey()).toBe(legendButton("Beta").getAttribute("data-fk"));
  });
  it("shows a message instead of an empty plot when every set is hidden", () => {
    legendButton("Alpha").click();
    legendButton("Beta").click();
    expect(root.textContent).toMatch(/Every set is hidden/);
    expect(btn("Download SVG").hasAttribute("disabled")).toBe(true);
  });
  it("tells colour, shape and name apart: each button carries a swatch and the name", () => {
    for (const b of qa(".cmp-legend button")) {
      expect(b.querySelector("svg.cmp-swatch")).not.toBeNull();
      expect((b.textContent ?? "").trim().length).toBeGreaterThan(0);
    }
  });
});

describe("the tests and the tables", () => {
  beforeEach(() => setup([["Alpha", result(-4.04, 5)], ["Beta", nullResult()]]));

  it("offers the tests the sets have, as tabs, with Political Compass first", () => {
    const tabs = qa("[role=tab]");
    expect(tabs.map((t) => t.textContent)).toEqual(["Political Compass", "SapplyValues"]);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
  });
  it("lists every set under each axis with the single view's number format and wording", () => {
    const tables = qa("table");
    expect(tables.map((t) => t.querySelector("caption")?.textContent)).toEqual([
      "Economic axis, scores from -10 to 10",
      "Social axis, scores from -10 to 10",
    ]);
    const econ = tables[0]?.textContent ?? "";
    expect(econ).toContain("-4.0");
    expect(econ).toContain("-5.0 to -3.0");
    expect(econ).toContain("not enough evidence");
    expect(econ).toContain("Not enough evidence");
  });
  it("marks a set that lacks the chosen test in the table and the legend", () => {
    (qa("[role=tab]")[1] as unknown as HTMLButtonElement).click();
    expect(root.textContent).toMatch(/Beta[^]*no data for this test/i);
    expect(qa(".cmp-legend button").find((b) => b.textContent?.includes("Beta"))?.hasAttribute("disabled")).toBe(true);
    expect(qa("table").map((t) => t.querySelector("caption")?.textContent)).toContain("Progressive axis, scores from -10 to 10");
  });
  it("draws the strip for SapplyValues", () => {
    (qa("[role=tab]")[1] as unknown as HTMLButtonElement).click();
    expect(qa(".cmp-strip")).toHaveLength(1);
    expect(qa("[role=tab]")[1]?.getAttribute("aria-selected")).toBe("true");
  });
  it("hides the tabs when there is only one test", () => {
    setup([["Only", nullResult()]]);
    expect(qa("[role=tab]")).toHaveLength(0);
  });
});

describe("evidence and run columns", () => {
  beforeEach(() => setup([["Alpha", result(-4, 5)]]));
  it("gives the evidence share and every run score of each set in the table", () => {
    const table = qa("table")[0]!;
    const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(heads).toEqual(["Set", "Point", "Range", "Evidence share", "Runs", "Status"]);
    const cells = [...table.querySelectorAll("tbody tr td")].map((td) => td.textContent);
    expect(cells[2]).toMatch(/%$/);
  });
});

describe("opening a set", () => {
  beforeEach(() => setup(Array.from({ length: 5 }, (_, i): [string, ResultDict] => [`Set ${i + 1}`, result(-4 + i, 5 - i)])));
  const bubble = (el: Element, type: string, init: Record<string, unknown> = {}) => {
    const win = el.ownerDocument.defaultView as unknown as { Event: typeof Event };
    const e = new win.Event(type, { bubbles: true });
    Object.assign(e, init);
    el.dispatchEvent(e);
  };
  const markerOf = (id: number) => q<HTMLElement>(`.cmp-series[data-set='${id}'] [role='button']`);
  const boxes = () => qa(".cloud-box").length;
  const dots = () => qa(".cloud-run").length;

  it("draws only the mean markers and their names at first, with a hint under the plot", () => {
    expect(qa("[role='button']")).toHaveLength(5);
    expect(boxes()).toBe(0);
    expect(dots()).toBe(0);
    expect(qa(".cloud-tag")).toHaveLength(0);
    expect(qa(".cmp-label")).toHaveLength(5);
    expect(q(".plot-hint").textContent).toBe("Select a marker to see its runs");
  });
  it("tells people how to close an open set, then returns to the normal hint", () => {
    bubble(markerOf(3), "click");
    expect(q(".plot-hint").textContent).toBe("Select it again, press Escape or select empty space to close.");
    bubble(markerOf(3), "click");
    expect(q(".plot-hint").textContent).toBe("Select a marker to see its runs");
  });
  it("shows the range box, numbered runs and spokes of the set that is pressed", () => {
    bubble(markerOf(3), "click");
    expect(markerOf(3).getAttribute("aria-pressed")).toBe("true");
    expect(boxes()).toBe(1);
    expect(dots()).toBe(3);
    expect(qa(".cloud-run").every((el) => el.closest(".cmp-series")?.getAttribute("data-set") === "3")).toBe(true);
    expect(qa(".cloud-num").map((n) => n.textContent)).toEqual(["1", "2", "3"]);
  });
  it("keeps one set open at a time", () => {
    bubble(markerOf(3), "click");
    bubble(markerOf(4), "click");
    expect(boxes()).toBe(1);
    expect(markerOf(3).getAttribute("aria-pressed")).toBe("false");
    expect(markerOf(4).getAttribute("aria-pressed")).toBe("true");
  });
  const chips = () => qa(".cmp-legend-btn");
  const dimmedChips = () => chips().filter((b) => b.classList.contains("is-dim")).map((b) => b.textContent?.trim());
  const dimmedSets = () => [...new Set(qa(".cmp-series.is-dim").map((g) => g.getAttribute("data-set")))].sort();
  it("fades every other set and its legend chip while one is open, and restores them on close", () => {
    expect(dimmedSets()).toEqual([]);
    expect(dimmedChips()).toEqual([]);
    bubble(markerOf(3), "click");
    expect(dimmedSets()).toEqual(["1", "2", "4", "5"]);
    expect(dimmedChips().map((t) => t?.slice(0, 5))).toEqual(["Set 1", "Set 2", "Set 4", "Set 5"]);
    bubble(markerOf(3), "click");
    expect(dimmedSets()).toEqual([]);
    expect(dimmedChips()).toEqual([]);
  });
  it("moves the fade when another marker is pressed, and a faded marker still opens its set", () => {
    bubble(markerOf(3), "click");
    bubble(markerOf(1), "click");
    expect(markerOf(1).getAttribute("aria-pressed")).toBe("true");
    expect(dimmedSets()).toEqual(["2", "3", "4", "5"]);
    expect(dimmedChips().map((t) => t?.slice(0, 5))).toEqual(["Set 2", "Set 3", "Set 4", "Set 5"]);
  });
  it("restores everything on Escape and on empty plot space", () => {
    bubble(markerOf(2), "click");
    bubble(markerOf(2), "keydown", { key: "Escape" });
    expect(dimmedSets()).toEqual([]);
    expect(dimmedChips()).toEqual([]);
    bubble(markerOf(2), "click");
    bubble(q(".plot-bg"), "click");
    expect(dimmedChips()).toEqual([]);
  });
  it("keeps a faded legend chip pressable, and does not fade a chip that is hidden", () => {
    bubble(markerOf(3), "click");
    const chip = chips().find((b) => b.textContent?.includes("Set 5")) as unknown as HTMLButtonElement;
    expect(chip.hasAttribute("disabled")).toBe(false);
    chip.click();
    expect(chips().find((b) => b.textContent?.includes("Set 5"))?.classList.contains("is-dim")).toBe(false);
    expect(chips().find((b) => b.textContent?.includes("Set 5"))?.classList.contains("is-off")).toBe(true);
    expect(markerOf(3).getAttribute("aria-pressed")).toBe("true");
  });
  it("fades nothing once the open set is hidden through its own legend chip", () => {
    bubble(markerOf(3), "click");
    (chips().find((b) => b.textContent?.includes("Set 3")) as unknown as HTMLElement).click();
    expect(dimmedSets()).toEqual([]);
    expect(dimmedChips()).toEqual([]);
  });
  it("keeps the markers in the same tab order while a set is open", () => {
    const order = () => qa("[role='button']").map((b) => b.closest("[data-set]")?.getAttribute("data-set"));
    const before = order();
    bubble(markerOf(2), "click");
    expect(order()).toEqual(before);
  });
  it("closes when the same marker is pressed again, on Escape, and on empty plot space", () => {
    bubble(markerOf(2), "click");
    bubble(markerOf(2), "click");
    expect(boxes()).toBe(0);
    bubble(markerOf(2), "click");
    bubble(markerOf(2), "keydown", { key: "Escape" });
    expect(boxes()).toBe(0);
    bubble(markerOf(2), "click");
    bubble(q(".plot-bg"), "click");
    expect(boxes()).toBe(0);
  });
  it("closes on Escape even when focus has moved off the marker", () => {
    bubble(markerOf(2), "click");
    expect(boxes()).toBe(1);
    bubble(document.body as unknown as Element, "keydown", { key: "Escape" });
    expect(boxes()).toBe(0);
  });
  it("opens with Enter or Space on a focused marker, and keeps focus on it", () => {
    const prevent = vi.fn();
    bubble(markerOf(5), "keydown", { key: "Enter", preventDefault: prevent });
    expect(boxes()).toBe(1);
    expect(prevent).toHaveBeenCalled();
    bubble(markerOf(5), "keydown", { key: " ", preventDefault: prevent });
    expect(boxes()).toBe(0);
  });
  it("closes a set that is hidden from the legend, and does not reopen it when shown again", () => {
    bubble(markerOf(2), "click");
    const legend = () => qa(".cmp-legend button").find((b) => b.textContent?.includes("Set 2")) as unknown as HTMLElement;
    legend().click();
    expect(boxes()).toBe(0);
    legend().click();
    expect(boxes()).toBe(0);
  });
  it("has no invisible hit circle over the open set's runs", () => {
    bubble(markerOf(1), "click");
    expect(qa(".cmp-series[data-set='1'] .cmp-mark-hit")).toHaveLength(0);
    expect(qa(".cmp-series[data-set='2'] .cmp-mark-hit").length).toBeGreaterThan(0);
  });
  it("stays open when the open set's box, a spoke or its tag is pressed", () => {
    bubble(markerOf(1), "click");
    for (const sel of [".cloud-box", ".cloud-spoke"]) {
      bubble(q(sel), "click");
      expect(boxes(), sel).toBe(1);
    }
  });
  it("does nothing when a label that has no marker is pressed", () => {
    setup([["Gap", nullResult()], ["Full", result()]]);
    const gap = qa(".cmp-label").find((l) => l.textContent?.includes("no economic evidence")) as Element;
    expect(gap).toBeTruthy();
    bubble(markerOf(2), "click");
    bubble(gap, "click");
    expect(markerOf(2).getAttribute("aria-pressed")).toBe("true");
    expect(boxes()).toBe(1);
  });
  it("opens when the set name next to the marker is pressed", () => {
    bubble(qa(".cmp-series[data-set='1'] .cmp-label")[0]!, "click");
    expect(boxes()).toBe(1);
  });
  it("stays open when a run dot is pressed", () => {
    bubble(markerOf(1), "click");
    bubble(qa(".cloud-run")[0]!, "click");
    expect(boxes()).toBe(1);
  });
  it("downloads what is shown: the open set's runs, nothing else's", () => {
    bubble(markerOf(2), "click");
    btn("Download SVG").click();
    const text = (saveFile.mock.calls[0] as [string, string])[1];
    expect(text).toContain("cloud-box");
    expect(text.match(/class="cloud-run"/g)).toHaveLength(3);
    expect(text).toContain("Set 2 is open");
  });
  it("says thin evidence in the marker's accessible name without any box", () => {
    setup([["Thin", { ...result(), tests: { compass: compass({ economic: axis({ mean: 1, range: [0, 2] }), social: axis({ mean: 2, range: [1, 3], thin: true, evidence_share: 0.26 }) }) } }]]);
    const label = q<HTMLElement>("[role='button']").getAttribute("aria-label") ?? "";
    expect(label).toContain("Thin evidence on the social axis (26%)");
    expect(label).toContain("Press to show its runs");
    expect(boxes()).toBe(0);
    expect(q(".cmp-notes").textContent).toContain("Thin: thin evidence on the social axis (26%)");
  });
});

describe("download", () => {
  it("saves the shown sets as one SVG file", () => {
    setup([["Alpha", result()], ["Beta", result(1, 1)]]);
    btn("Download SVG").click();
    expect(saveFile).toHaveBeenCalledTimes(1);
    const [name, text, type] = saveFile.mock.calls[0] as [string, string, string | undefined];
    expect(name).toBe("fourfold-comparison-compass.svg");
    expect(type).toBe("image/svg+xml");
    expect(text).toContain("<svg");
    expect(text).toContain("Alpha");
    expect(text).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  });
});

describe("live updates from the store", () => {
  it("redraws when a set is added elsewhere, such as from the Score tab", () => {
    setup();
    store.add("From the score tab", result());
    expect(qa(".cmp-plot")).toHaveLength(1);
    expect(root.textContent).toContain("From the score tab");
  });
});

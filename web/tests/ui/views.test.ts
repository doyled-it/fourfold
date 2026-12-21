import { parseHTML } from "linkedom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResultDict } from "../../src/scoring/aggregate";
import { createCompareStore, type CompareStore } from "../../src/ui/compareStore";
import { mountViews, type ViewsDeps } from "../../src/ui/views";
import { axis, compass } from "./fixtures";

const flush = () => new Promise((r) => setTimeout(r, 0));
const result: ResultDict = { schema: 2, source: null, model: "m", runs: 3, seed: 1, tests: { compass: compass({ economic: axis(), social: axis() }) } };

let ev: (type: string, init?: object) => Event;
let slot: HTMLElement;
let score: HTMLElement;
let comparePanel: HTMLElement;
let store: CompareStore;
let loadCompare: ReturnType<typeof vi.fn>;
const created = vi.fn();

function setup(load?: ViewsDeps["loadCompare"]) {
  const { document, window } = parseHTML(
    '<!doctype html><html><body><div id="slot"></div><div id="app"></div><div id="compare" hidden></div></body></html>',
  );
  ev = (type, init) => new (window as unknown as { Event: new (t: string, i?: object) => Event }).Event(type, init);
  (globalThis as unknown as { document: Document }).document = document as unknown as Document;
  slot = document.getElementById("slot") as unknown as HTMLElement;
  score = document.getElementById("app") as unknown as HTMLElement;
  comparePanel = document.getElementById("compare") as unknown as HTMLElement;
  store = createCompareStore();
  created.mockClear();
  loadCompare = vi.fn(async () => ({ createCompare: (root: HTMLElement) => { created(root); root.textContent = "compare view"; return { refresh() {} }; } }));
  return mountViews({ tabsSlot: slot, scorePanel: score, comparePanel, store, saveFile: vi.fn(), loadCompare: load ?? (loadCompare as unknown as ViewsDeps["loadCompare"]) });
}
const tabs = () => [...slot.querySelectorAll("[role=tab]")] as unknown as HTMLButtonElement[];

beforeEach(() => setup());

describe("view tabs", () => {
  it("starts on Score with Compare hidden, and loads nothing yet", () => {
    expect(tabs().map((t) => t.textContent)).toEqual(["Score", "Compare"]);
    expect(tabs()[0]?.getAttribute("aria-selected")).toBe("true");
    expect(score.hasAttribute("hidden")).toBe(false);
    expect(comparePanel.hasAttribute("hidden")).toBe(true);
    expect(loadCompare).not.toHaveBeenCalled();
  });
  it("labels the panels by their tabs", () => {
    expect(score.getAttribute("role")).toBe("tabpanel");
    expect(score.getAttribute("aria-labelledby")).toBe(tabs()[0]?.id);
    expect(comparePanel.getAttribute("aria-labelledby")).toBe(tabs()[1]?.id);
  });
  it("loads the compare chunk once, on first use, and shows it", async () => {
    tabs()[1]?.click();
    expect(comparePanel.hasAttribute("hidden")).toBe(false);
    expect(score.hasAttribute("hidden")).toBe(true);
    expect(comparePanel.textContent).toMatch(/Loading/);
    await flush();
    expect(comparePanel.textContent).toBe("compare view");
    tabs()[0]?.click();
    tabs()[1]?.click();
    await flush();
    expect(loadCompare).toHaveBeenCalledTimes(1);
    expect(created).toHaveBeenCalledTimes(1);
  });
  it("moves between tabs with the arrow keys", () => {
    tabs()[0]?.dispatchEvent(Object.assign(ev("keydown"), { key: "ArrowRight" }));
    expect(tabs()[1]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs()[1]?.getAttribute("tabindex")).toBe("0");
    expect(tabs()[0]?.getAttribute("tabindex")).toBe("-1");
  });
  it("shows how many sets are in the comparison on the tab, and updates it", () => {
    store.add("A", result);
    store.add("B", result);
    expect(tabs()[1]?.textContent).toBe("Compare (2)");
    expect(tabs()[1]?.getAttribute("aria-label")).toBe("Compare, 2 sets");
    store.remove(store.sets()[0]?.id as number);
    expect(tabs()[1]?.getAttribute("aria-label")).toBe("Compare, 1 set");
  });
  it("says so and offers a retry when the chunk fails to load", async () => {
    let fail = true;
    setup(async () => {
      if (fail) throw new Error("offline");
      return { createCompare: (root: HTMLElement) => { root.textContent = "ok"; return { refresh() {} }; } };
    });
    tabs()[1]?.click();
    await flush();
    expect(comparePanel.textContent).toMatch(/could not be loaded/);
    fail = false;
    ([...comparePanel.querySelectorAll("button")].find((b) => b.textContent?.includes("Try again")) as unknown as HTMLButtonElement).click();
    await flush();
    expect(comparePanel.textContent).toBe("ok");
  });
});

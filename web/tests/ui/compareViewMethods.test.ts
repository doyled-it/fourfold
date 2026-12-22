import { parseHTML } from "linkedom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SAME_MODEL_NOTE } from "../../src/scoring/agreement";
import { createCompare, type CompareDeps } from "../../src/ui/compare";
import { createCompareStore, type CompareStore } from "../../src/ui/compareStore";
import { SETS, compareResults, resultFor } from "../fixtures/compareSets";

const flush = () => new Promise((r) => setTimeout(r, 0));
let ev: (type: string) => Event;
let store: CompareStore;
let saveFile: ReturnType<typeof vi.fn<CompareDeps["saveFile"]>>;
let root: HTMLElement;

function setup(files: string[] = SETS.map((s) => s.file)) {
  const { document, window } = parseHTML('<!doctype html><html><body><div id="root"></div></body></html>');
  ev = (type) => new (window as unknown as { Event: typeof Event }).Event(type, { bubbles: true });
  (globalThis as unknown as { document: Document }).document = document as unknown as Document;
  (window as unknown as { HTMLElement: { prototype: { focus: () => void } } }).HTMLElement.prototype.focus = function () {};
  store = createCompareStore();
  compareResults().forEach((r, i) => {
    const spec = SETS[i]!;
    if (files.includes(spec.file)) store.add(spec.file, r);
  });
  saveFile = vi.fn<CompareDeps["saveFile"]>();
  root = document.getElementById("root") as unknown as HTMLElement;
  return createCompare(root, { store, saveFile });
}
const qa = (sel: string): Element[] => [...root.querySelectorAll(sel)];
const q = (sel: string): Element => root.querySelector(sel) as Element;
const click = (el: Element) => el.dispatchEvent(ev("click"));

beforeEach(() => setup());

describe("compare view with both methods", () => {
  it("shows the Methods toggle (Both by default) and the marker key above the tables", () => {
    expect(qa(".methods-seg input")).toHaveLength(3);
    expect(q(".methods-seg input[value='both']").hasAttribute("checked")).toBe(true);
    expect(qa(".legend-methods li")).toHaveLength(3);
    expect(q(".legend-methods").textContent).toContain("cut-out centre");
  });

  it("shows no toggle or key when no set has a direct block", () => {
    setup(["plain"]);
    expect(qa(".methods-seg")).toHaveLength(0);
    expect(qa(".legend-methods")).toHaveLength(0);
    expect(qa(".method-mark")).toHaveLength(0);
  });

  it("the Direct view draws only direct markers and says the plain set has no direct result", () => {
    const input = q(".methods-seg input[value='direct']") as HTMLInputElement;
    input.checked = true;
    input.dispatchEvent(ev("change"));
    const buttons = qa(".cmp-plot [role='button']");
    expect(buttons.length).toBe(7);
    expect(buttons.every((b) => b.getAttribute("data-method") === "direct")).toBe(true);
    expect(q(".cmp-notes").textContent).toContain("plain: no direct placement result");
  });

  it("pressing a direct marker opens its box and passage tag, never run dots", () => {
    click(q(".cmp-plot [data-set='2'] [data-method='direct'][role='button']"));
    expect(qa(".cmp-plot .cloud-run")).toHaveLength(0);
    expect(qa(".cmp-plot .cloud-box").length).toBeGreaterThan(0);
    expect(q(".cmp-plot").textContent).toContain("154 of 385 passages");
    expect(qa(".cmp-plot .cmp-series.is-dim").length).toBeGreaterThan(0);
    expect(qa(".cmp-legend-btn.is-dim").length).toBe(7);
  });

  it("switching the view to Questionnaire closes an open direct marker", () => {
    click(q(".cmp-plot [data-set='2'] [data-method='direct'][role='button']"));
    const input = q(".methods-seg input[value='questionnaire']") as HTMLInputElement;
    input.checked = true;
    input.dispatchEvent(ev("change"));
    expect(qa(".cmp-plot .cloud-box")).toHaveLength(0);
    expect(qa(".cmp-plot .method-mark-d")).toHaveLength(0);
  });

  it("each axis table has a Method column and a direct row for every set with a direct block", () => {
    const tables = qa("table.cmp-table");
    expect(tables).toHaveLength(2);
    const t = tables[0] as Element;
    expect([...t.querySelectorAll("thead th")].map((c) => c.textContent)).toContain("Method");
    expect(t.querySelectorAll("tr[data-method='direct']")).toHaveLength(7);
    expect(t.querySelectorAll("tr[data-method='questionnaire']")).toHaveLength(8);
    const mao = [...t.querySelectorAll("tr[data-method='direct']")].find((r) => r.textContent?.includes("mao"));
    expect(mao?.textContent).toContain("92 of 385 passages");
    expect(mao?.textContent).toContain("one pooled score");
    const bakunin = [...t.querySelectorAll("tr[data-method='direct']")].find((r) => r.textContent?.includes("bakunin"));
    expect(bakunin?.textContent).toMatch(/Thin/);
  });

  it("says so when a set's direct result has no score on an axis", () => {
    setup([]);
    const r = resultFor(SETS[0]!);
    const d = r.methods!.direct!.tests["compass"]!;
    d.axes["social"] = { ...d.axes["social"]!, mean: null, range: null, not_enough_evidence: true };
    store.add("odd", r);
    const rows = qa("tr[data-method='direct']");
    expect(rows.some((row) => row.textContent?.includes("No direct score on this axis"))).toBe(true);
  });

  it("a questionnaire row with no data spans exactly the five data columns beside the Method cell", () => {
    setup([]);
    const r = resultFor(SETS[0]!);
    delete (r.tests as Record<string, unknown>)["sapply"];
    store.add("compass-only", r);
    const plain = resultFor(SETS[SETS.length - 1]!);
    delete (plain.tests as Record<string, unknown>)["compass"];
    store.add("no-compass", plain);
    const empty = qa("tr[data-method='questionnaire'] td[colspan]");
    expect(empty.length).toBeGreaterThan(0);
    for (const cell of empty) expect(cell.getAttribute("colspan")).toBe("5");
  });

  it("has no Method column for a comparison without direct sets", () => {
    setup(["plain"]);
    expect(qa("table.cmp-table thead th").map((c) => c.textContent)).not.toContain("Method");
  });

  it("gives an agreement line per set with icon and text, the quadrant sentence, and the same-model note once", () => {
    const lines = qa(".agreement-set");
    expect(lines).toHaveLength(7);
    const lenin = lines.find((l) => l.textContent?.includes("lenin"))!;
    expect(lenin.querySelector("[data-verdict='disagree'] svg")).not.toBeNull();
    expect(lenin.textContent).toContain("Disagree");
    expect(lenin.textContent).toMatch(/quadrant|differently|read/i);
    const mao = lines.find((l) => l.textContent?.includes("mao"))!;
    expect(mao.textContent).toContain("Economic");
    expect(root.textContent!.split(SAME_MODEL_NOTE).length - 1).toBe(1);
  });

  it("Download SVG carries both markers and the key", () => {
    click(q(".cmp-plot [data-set='2'] [data-method='direct'][role='button']"));
    click(qa("button").find((b) => b.textContent?.includes("Download SVG"))!);
    const [name, text] = saveFile.mock.calls[0]!;
    expect(name).toBe("fourfold-comparison-compass.svg");
    expect(text).toContain("method-mark-d");
    expect(text).toContain("154 of 385 passages");
  });

  it("mentions the direct block in the set list", async () => {
    await flush();
    expect(qa(".cmp-set").filter((s) => s.textContent?.includes("Direct placement")).length).toBe(7);
  });
});

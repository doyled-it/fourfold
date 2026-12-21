import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { compareModel, exportCompareSvg, exportCss, renderCompare, type SeriesInput } from "../../src/ui/comparePlot";
import { axis, compass, nullAxis } from "./fixtures";

const { document } = parseHTML("<!doctype html><html><body></body></html>");
(globalThis as unknown as { document: Document }).document = document as unknown as Document;

const both = (e: number, s: number, thin = false) =>
  compass({ economic: axis({ mean: e, range: [e - 1, e + 1], thin }), social: axis({ mean: s, range: [s - 1, s + 1] }) });
const input = (id: number, name: string, test: SeriesInput["test"], visible = true): SeriesInput => ({ id, slot: id - 1, name, test, visible });

const sets = (): SeriesInput[] => [
  input(1, "Alpha", both(-4, 5)),
  input(2, "Beta <b>&\"", both(3, -2, true)),
  input(3, "Gamma", compass({ economic: nullAxis(), social: axis({ mean: 1, range: [0, 2] }) })),
  input(4, "Hidden one", both(0, 0), false),
];

describe("renderCompare", () => {
  const model = compareModel(sets(), "compass");
  const root = renderCompare(model);
  const all = (sel: string) => [...root.querySelectorAll(sel)];

  it("is a labelled group with no inline style, and each mean marker is a button", () => {
    expect(root.getAttribute("role")).toBe("group");
    expect(all("[role='button']")).toHaveLength(2);
    expect(all("[role='button']").every((b) => b.getAttribute("aria-pressed") === "false" && b.getAttribute("tabindex") === "0")).toBe(true);
    expect(root.getAttribute("aria-label")).toContain("Alpha");
    expect(root.outerHTML).not.toMatch(/\sstyle=/);
  });
  it("draws one filled marker per set that has a point, and never a hollow or dashed mark", () => {
    expect(all(".cmp-mark")).toHaveLength(2);
    expect(root.outerHTML).not.toMatch(/hollow|dash/);
  });
  it("draws only the means and names until a set is open, and keeps the labelled band for the null axis", () => {
    expect(all(".cloud-run")).toHaveLength(0);
    expect(all(".cloud-box")).toHaveLength(0);
    expect(all(".cloud-tag")).toHaveLength(0);
    expect(all(".cmp-band")).toHaveLength(1);
    expect(root.textContent).toContain("Gamma: no economic evidence");
  });
  it("draws the numbered runs, spokes, range box and tag of the open set only", () => {
    const open = renderCompare(model, { openId: 2 });
    const q = (sel: string) => [...open.querySelectorAll(sel)];
    expect(q(".cloud-run")).toHaveLength(3);
    expect(q(".cloud-num").length).toBe(3);
    expect(q(".cloud-fill")).toHaveLength(1);
    expect(q(".cloud-spoke")).toHaveLength(3);
    expect(q(".cloud-tag").length).toBeGreaterThan(0);
    expect(q(".cloud-run").every((el) => el.closest(".cmp-series")?.getAttribute("data-set") === "2")).toBe(true);
    expect(q("[aria-pressed='true']")).toHaveLength(1);
    expect(open.outerHTML).not.toMatch(/dash|hollow/);
  });
  it("draws plain shapes in an exported drawing, with no buttons", () => {
    const flat = renderCompare(model, { interactive: false, openId: 1 });
    expect(flat.getAttribute("role")).toBe("img");
    expect(flat.querySelectorAll("[role='button']")).toHaveLength(0);
    expect(flat.querySelectorAll(".cmp-series:not(.cmp-top) .cmp-mark")).toHaveLength(2);
    expect(flat.querySelectorAll(".cloud-run")).toHaveLength(3);
  });
  it("names every drawn set on the plot, and leaves the hidden set out", () => {
    expect(root.textContent).toContain("Alpha");
    expect(root.textContent).not.toContain("Hidden one");
  });
  it("names the four sides of the square like the single plot", () => {
    const sides = all(".plot-label").map((t) => t.textContent);
    expect(sides).toEqual(expect.arrayContaining(["Authority", "Liberty", "Left", "Right"]));
  });
  it("colours each set through its own class", () => {
    expect(all(".cmp-s1").length).toBeGreaterThan(0);
    expect(all(".cmp-s2").length).toBeGreaterThan(0);
    expect(all(".cmp-s4")).toHaveLength(0);
  });
});

describe("exportCompareSvg", () => {
  const model = compareModel(sets(), "compass");
  const text = exportCompareSvg(model, "Political Compass");

  it("is one standalone SVG document", () => {
    expect(text.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg ')).toBe(true);
    expect(text).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(text.trimEnd().endsWith("</svg>")).toBe(true);
  });
  it("has no external references, scripts or inline event handlers", () => {
    const withoutNamespace = text.replace("http://www.w3.org/2000/svg", "");
    expect(withoutNamespace).not.toMatch(/https?:|\/\/|href|url\((?!#)|@import|<image|<script|foreignObject|<use\b|\son[a-z]+=/i);
  });
  it("bakes the legend into the file with every visible set and a plain explanation", () => {
    expect(text).toContain("Alpha");
    expect(text).toContain("Gamma");
    expect(text).not.toContain("Hidden one");
    expect(text).toContain("The marker is the mean of the runs");
    expect(text).not.toContain("Select a marker");
    expect(text).not.toMatch(/hollow|dashed/);
  });
  it("shows only means and names when no set is open, and the open set's runs when one is", () => {
    expect(text).not.toContain('class="cloud-run"');
    expect(text).not.toContain('class="cloud-box');
    const open = exportCompareSvg(model, "Political Compass", 1);
    expect(open.match(/class="cloud-run"/g)).toHaveLength(3);
    expect(open).toContain("Alpha is open: The numbered dots are the runs and the shaded box is the range");
    expect(open).toContain("a faded edge means thin evidence");
  });
  it("escapes set names", () => {
    expect(text).not.toContain("<b>");
    expect(text).toContain("&lt;b&gt;&amp;&quot;");
    expect(text).not.toMatch(/="[^"]*[<][^"]*"/);
  });
  it("uses a light, theme neutral background and literal colours", () => {
    expect(text).toContain(".cmp-export-bg{fill:#ffffff}");
    expect(text).not.toContain("var(");
    expect(text).toContain("#1a44c4");
  });
  it("carries a rule for every class it uses", () => {
    const css = exportCss();
    const used = new Set([...text.matchAll(/class="([^"]+)"/g)].flatMap((m) => (m[1] ?? "").split(/\s+/)));
    expect(used.size).toBeGreaterThan(10);
    for (const cls of used) {
      if (/^cmp-s\d$/.test(cls) || cls === "cmp-series") continue;
      expect(css, cls).toContain(`.${cls}`);
    }
    for (const n of [1, 2, 3]) expect(css).toContain(`.cmp-s${n} .cmp-mark`);
  });
  it("grows the height for the legend, and sets width and height", () => {
    const m = text.match(/viewBox="0 0 (\d+) (\d+)"/);
    expect(Number(m?.[2])).toBeGreaterThan(model.height);
    expect(text).toMatch(/\swidth="800"/);
  });
});

describe("dimming the sets that are not open", () => {
  const model = compareModel(sets(), "compass");
  const dimmed = (openId: number | null) => {
    const root = renderCompare(model, { openId });
    return [...root.querySelectorAll(".cmp-series.is-dim")].map((g) => g.getAttribute("data-set"));
  };
  it("dims nothing while no set is open", () => {
    expect(dimmed(null)).toEqual([]);
  });
  it("dims every other set's marker, name and side bar entry, and leaves the open set alone", () => {
    const found = new Set(dimmed(1));
    expect(found).toEqual(new Set(["2", "3"]));
    const root = renderCompare(model, { openId: 1 });
    expect(root.querySelectorAll(".cmp-series[data-set='1'].is-dim")).toHaveLength(0);
    expect(root.querySelectorAll(".cmp-series[data-set='2'].is-dim .cmp-label").length).toBeGreaterThan(0);
  });
  it("keeps the markers in model order for the keyboard, and draws a click-through copy of the open marker on top", () => {
    const root = renderCompare(model, { openId: 1 });
    const buttons = [...root.querySelectorAll("[role='button']")].map((m) => m.closest("[data-set]")?.getAttribute("data-set"));
    expect(buttons).toEqual(["1", "2"]);
    const kids = [...root.children].filter((c) => c.getAttribute("class")?.startsWith("cmp-series"));
    const top = kids[kids.length - 1] as Element;
    expect(top.getAttribute("class")).toContain("cmp-top");
    expect(top.getAttribute("data-set")).toBe("1");
    expect(top.getAttribute("aria-hidden")).toBe("true");
    expect(top.querySelectorAll("[role='button'], [data-mean], .cmp-label")).toHaveLength(0);
    expect(top.querySelectorAll(".cmp-mark").length).toBeGreaterThan(0);
    expect(renderCompare(model, { openId: null }).querySelectorAll(".cmp-top")).toHaveLength(0);
  });
  it("draws the open set's name after the faded names, so they never cover it", () => {
    const root = renderCompare(model, { openId: 1 });
    const names = [...root.querySelectorAll(".cmp-label")].map((m) => m.closest("[data-set]")?.getAttribute("data-set"));
    expect(names.lastIndexOf("1")).toBeGreaterThan(names.lastIndexOf("2"));
  });
  it("the export carries the same dimming, in its legend rows too, with a literal rule", () => {
    const text = exportCompareSvg(model, "Political Compass", 1);
    expect(text).toContain(".cmp-series.is-dim{opacity:");
    expect(text.match(/class="cmp-series cmp-s2 is-dim"/g)?.length).toBeGreaterThan(1);
    expect(exportCompareSvg(model, "Political Compass")).not.toContain('is-dim"');
    expect(text).toContain(".cmp-top{pointer-events:none}");
  });
});

describe("exportCompareSvg with hostile text", () => {
  // Every code point XML 1.0 allows. Anything else makes the file not well formed.
  const illegal = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
  const nasty = "a\u0000b\u000bc\ud800d\udc00e\ufffef\uffff&<>\"'g\t\u{1F600}";
  const text = exportCompareSvg(compareModel([input(1, nasty, both(1, 1)), input(2, "Plain", both(2, 2))], "compass"), `Test ${nasty}`);

  it("leaves no character that XML 1.0 forbids", () => {
    expect(text).not.toMatch(illegal);
  });
  it("keeps the legal text and the escapes around the stripped characters", () => {
    expect(text).toContain("abcdef&amp;&lt;&gt;&quot;'g");
    expect(text).toContain("\u{1F600}");
  });
  it("is clean in attributes too", () => {
    const m = compareModel([input(1, "ok", both(1, 1))], "compass");
    m.ariaLabel = `label\u0000\u000b\ud800 "x"`;
    const out = exportCompareSvg(m, "t");
    expect(out).not.toMatch(illegal);
    expect(out).toContain('aria-label="label &quot;x&quot;');
  });
});


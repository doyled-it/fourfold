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

  it("is an image with a label and no inline style", () => {
    expect(root.getAttribute("role")).toBe("img");
    expect(root.getAttribute("aria-label")).toContain("Alpha");
    expect(root.outerHTML).not.toMatch(/\sstyle=/);
  });
  it("draws a marker per set that has a point, and a hollow one for thin evidence", () => {
    expect(all(".cmp-mark")).toHaveLength(2);
    expect(all(".cmp-hollow")).toHaveLength(1);
  });
  it("draws a dashed range bar for thin evidence and a labelled band for the null axis", () => {
    expect(all(".cmp-dashed").length).toBeGreaterThan(0);
    expect(all(".cmp-band")).toHaveLength(1);
    expect(root.textContent).toContain("Gamma: no economic evidence");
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
    expect(withoutNamespace).not.toMatch(/https?:|\/\/|href|url\(|@import|<image|<script|foreignObject|<use\b|\son[a-z]+=/i);
  });
  it("bakes the legend into the file with every visible set and a plain explanation", () => {
    expect(text).toContain("Alpha");
    expect(text).toContain("Gamma");
    expect(text).not.toContain("Hidden one");
    expect(text).toContain("hollow marker");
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

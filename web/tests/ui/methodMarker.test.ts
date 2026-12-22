import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { SHAPES, markerGeometry } from "../../src/ui/comparePlot";
import { methodMarker } from "../../src/ui/methodMarker";

const { document } = parseHTML("<!doctype html><html><body></body></html>");
(globalThis as unknown as { document: Document }).document = document as unknown as Document;

const shapeEl = (el: Element): Element => el.querySelector(".cmp-mark") as Element;

describe("methodMarker", () => {
  it.each(SHAPES)("questionnaire %s is one solid shape with no cut-out", (shape) => {
    const g = methodMarker(shape, 100, 120, 10, "questionnaire");
    expect(g.getAttribute("class")).toContain("method-mark-q");
    expect(g.querySelectorAll(".cmp-mark")).toHaveLength(1);
    expect(g.querySelector(".method-cut")).toBeNull();
  });

  it.each(SHAPES)("direct %s is the same shape plus a smaller cut-out centre of the same shape", (shape) => {
    const q = methodMarker(shape, 100, 120, 10, "questionnaire");
    const d = methodMarker(shape, 100, 120, 10, "direct");
    expect(d.getAttribute("class")).toContain("method-mark-d");
    const outerQ = shapeEl(q);
    const outerD = shapeEl(d);
    expect(outerD.tagName.toLowerCase()).toBe(outerQ.tagName.toLowerCase());
    expect(outerD.getAttribute("class")).toBe(outerQ.getAttribute("class"));
    expect(outerD.getAttribute("points") ?? outerD.getAttribute("r")).toBe(outerQ.getAttribute("points") ?? outerQ.getAttribute("r"));
    const cut = d.querySelector(".method-cut") as Element;
    expect(cut).not.toBeNull();
    expect(cut.tagName.toLowerCase()).toBe(outerD.tagName.toLowerCase());
    // The cut-out is drawn after the shape and is smaller (radius ratio 0.45).
    expect(outerD.compareDocumentPosition(cut) & 4).toBeTruthy();
    const small = markerGeometry(shape, 100, 120, 4.5);
    if (small.kind === "circle") expect(Number(cut.getAttribute("r"))).toBeCloseTo(4.5);
    else expect(cut.getAttribute("points")).toBe(small.points);
  });

  it("takes its colour from the series class, not from an inline attribute", () => {
    const d = methodMarker("circle", 0, 0, 10, "direct");
    for (const el of Array.from(d.querySelectorAll("*"))) {
      expect(el.getAttribute("fill")).toBeNull();
      expect(el.getAttribute("style")).toBeNull();
    }
  });
});

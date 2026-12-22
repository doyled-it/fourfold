// The marker rule for the two methods. The questionnaire marker is the set's
// solid shape. The direct marker is the same shape and colour with a smaller
// cut-out centre filled with the plot background. No dashes, letters or colour-only cue.
import { markerGeometry, type Shape } from "./comparePlot";
import { svg } from "./dom";

export type MethodKind = "questionnaire" | "direct";

/** The cut-out is this share of the marker radius. */
export const CUT_RATIO = 0.45;

function shapeEl(shape: Shape, cx: number, cy: number, r: number, cls: string): SVGElement {
  const g = markerGeometry(shape, cx, cy, r);
  return g.kind === "circle" ? svg("circle", { class: cls, cx: g.cx, cy: g.cy, r: g.r }) : svg("polygon", { class: cls, points: g.points });
}

/** A group holding the marker. Every colour comes from classes, so a parent class sets `--series`. */
export function methodMarker(shape: Shape, cx: number, cy: number, r: number, kind: MethodKind): SVGElement {
  const g = svg("g", { class: `method-mark ${kind === "direct" ? "method-mark-d" : "method-mark-q"}` }, shapeEl(shape, cx, cy, r, "cmp-mark"));
  if (kind === "direct") g.append(shapeEl(shape, cx, cy, r * CUT_RATIO, "method-cut"));
  return g;
}

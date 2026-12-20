// The compass plot. `plotModel` is pure: it turns one test result into
// geometry and labels. `renderPlot` draws that model as SVG. Every colour comes
// from a CSS class, so the page needs no inline styles.
import type { AxisResult, TestResult } from "../scoring/aggregate";
import { svg } from "./dom";
import { capitalise, summarize } from "./summary";

export const LIMIT = 10;
export const CENTER = 200;
export const PAD = 28;
export const SIZE = 344;
const UNIT = SIZE / (2 * LIMIT);
const HEIGHT = 400;
const STRIP_X = 404;
const STRIP_W = 30;
const STRIP_CENTER = STRIP_X + STRIP_W / 2;
const MIN_BAND = 10;

const clip = (v: number): number => Math.max(-LIMIT, Math.min(LIMIT, v));
/** Economic score to x. */
export const toX = (v: number): number => CENTER + clip(v) * UNIT;
/** Social or progressive score to y, positive up. */
export const toY = (v: number): number => CENTER - clip(v) * UNIT;

export interface Bar {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
export interface Dot {
  cx: number;
  cy: number;
}
export interface Label {
  text: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  /** Degrees, around (x, y). */
  rotate: number;
}
export interface AxisMark {
  axis: string;
  bar: Bar | null;
  runs: Dot[];
  dashed: boolean;
}
export interface Band {
  axis: string;
  orientation: "horizontal" | "vertical";
  x: number;
  y: number;
  width: number;
  height: number;
  line: Bar;
  dashed: boolean;
  label: string;
  labelX: number;
  labelY: number;
  rotate: number;
}
export interface StripMark {
  point: Dot & { hollow: boolean };
  bar: Bar | null;
  runs: Dot[];
  dashed: boolean;
}
export interface Strip {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  mark: StripMark | null;
  notice: string | null;
}
export interface Quadrant {
  key: "auth_left" | "auth_right" | "lib_left" | "lib_right";
  hue: "red" | "blue" | "green" | "yellow";
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface PlotModel {
  viewBox: string;
  width: number;
  height: number;
  square: { x: number; y: number; size: number };
  quadrants: Quadrant[];
  /** The two lines through the middle of the square. */
  axisLines: Bar[];
  labels: Label[];
  marks: AxisMark[];
  point: (Dot & { hollow: boolean }) | null;
  bands: Band[];
  message: { text: string; x: number; y: number } | null;
  strip: Strip | null;
  legend: string;
  summary: string;
  ariaLabel: string;
}

const present = (axis: AxisResult | undefined): axis is AxisResult & { mean: number } =>
  axis !== undefined && axis.mean !== null;

const runScores = (axis: AxisResult): number[] => axis.per_run.filter((v): v is number => v !== null);

function legendFor(test: TestResult, thinAxes: string[]): string {
  let text = "The point is the mean of the runs. The bar is its range. Faint dots are single runs.";
  if (thinAxes.length > 0) {
    text += ` Evidence is thin on the ${thinAxes.join(" and ")} axis, so its bar is dashed and the point is hollow.`;
  }
  if (Object.values(test.axes).some((a) => a.not_enough_evidence)) {
    text += " An axis with no evidence has no point.";
  }
  return text;
}

/** The static parts of a plot: the square, its quadrants, the axis lines and the side labels. */
export interface PlotFrame {
  viewBox: string;
  width: number;
  height: number;
  square: { x: number; y: number; size: number };
  quadrants: Quadrant[];
  axisLines: Bar[];
  labels: Label[];
}

export function plotFrame(hasStrip: boolean): PlotFrame {
  const width = hasStrip ? STRIP_X + STRIP_W + 36 : HEIGHT;
  const half = SIZE / 2;
  const quadrants: Quadrant[] = [
    { key: "auth_left", hue: "red", x: PAD, y: PAD, width: half, height: half },
    { key: "auth_right", hue: "blue", x: CENTER, y: PAD, width: half, height: half },
    { key: "lib_left", hue: "green", x: PAD, y: CENTER, width: half, height: half },
    { key: "lib_right", hue: "yellow", x: CENTER, y: CENTER, width: half, height: half },
  ];
  const axisLines: Bar[] = [
    { x1: PAD, y1: CENTER, x2: PAD + SIZE, y2: CENTER },
    { x1: CENTER, y1: PAD, x2: CENTER, y2: PAD + SIZE },
  ];
  const labels: Label[] = [
    { text: "Authority", x: CENTER, y: 19, anchor: "middle", rotate: 0 },
    { text: "Liberty", x: CENTER, y: 394, anchor: "middle", rotate: 0 },
    { text: "Left", x: 20, y: CENTER, anchor: "middle", rotate: -90 },
    { text: "Right", x: 380, y: CENTER, anchor: "middle", rotate: 90 },
  ];
  if (hasStrip) {
    labels.push(
      // Rotated beside the strip, like the colour bar of the command line plot.
      { text: "Progressive", x: STRIP_X + STRIP_W + 18, y: PAD, anchor: "end", rotate: -90 },
      { text: "Conservative", x: STRIP_X + STRIP_W + 18, y: PAD + SIZE, anchor: "start", rotate: -90 },
    );
  }
  return {
    viewBox: `0 0 ${width} ${HEIGHT}`,
    width,
    height: HEIGHT,
    square: { x: PAD, y: PAD, size: SIZE },
    quadrants,
    axisLines,
    labels,
  };
}

export function plotModel(test: TestResult): PlotModel {
  const econ = test.axes["economic"];
  const social = test.axes["social"];
  const prog = test.axes["progressive"];
  const hasStrip = prog !== undefined;
  const frame = plotFrame(hasStrip);
  const { quadrants, axisLines, labels } = frame;

  const thinAxes: string[] = [];
  for (const [name, a] of Object.entries(test.axes)) if (a.thin && a.mean !== null) thinAxes.push(name);

  let point: PlotModel["point"] = null;
  const marks: AxisMark[] = [];
  const bands: Band[] = [];
  let message: PlotModel["message"] = null;

  if (present(econ) && present(social)) {
    const cx = toX(econ.mean);
    const cy = toY(social.mean);
    point = { cx, cy, hollow: econ.thin || social.thin };
    marks.push({
      axis: "economic",
      bar: econ.range ? { x1: toX(econ.range[0]), y1: cy, x2: toX(econ.range[1]), y2: cy } : null,
      runs: runScores(econ).map((v) => ({ cx: toX(v), cy })),
      dashed: econ.thin,
    });
    marks.push({
      axis: "social",
      bar: social.range ? { x1: cx, y1: toY(social.range[0]), x2: cx, y2: toY(social.range[1]) } : null,
      runs: runScores(social).map((v) => ({ cx, cy: toY(v) })),
      dashed: social.thin,
    });
  } else if (present(social)) {
    // Economic is missing: a full-width band at the social value.
    const [lo, hi] = social.range ?? [social.mean, social.mean];
    const top = Math.min(toY(hi), toY(lo));
    const bottom = Math.max(toY(hi), toY(lo));
    const h = Math.max(bottom - top, MIN_BAND);
    const mid = toY(social.mean);
    const y = Math.max(PAD, Math.min(PAD + SIZE - h, mid - h / 2));
    bands.push({
      axis: "economic",
      orientation: "horizontal",
      x: PAD,
      y,
      width: SIZE,
      height: h,
      line: { x1: PAD, y1: mid, x2: PAD + SIZE, y2: mid },
      dashed: social.thin,
      label: "Economic axis: not enough evidence",
      labelX: CENTER,
      labelY: y - 6 > PAD + 8 ? y - 6 : y + h + 14,
      rotate: 0,
    });
  } else if (present(econ)) {
    const [lo, hi] = econ.range ?? [econ.mean, econ.mean];
    const left = Math.min(toX(hi), toX(lo));
    const right = Math.max(toX(hi), toX(lo));
    const w = Math.max(right - left, MIN_BAND);
    const mid = toX(econ.mean);
    const x = Math.max(PAD, Math.min(PAD + SIZE - w, mid - w / 2));
    const labelX = x - 6 > PAD + 8 ? x - 6 : x + w + 14;
    bands.push({
      axis: "social",
      orientation: "vertical",
      x,
      y: PAD,
      width: w,
      height: SIZE,
      line: { x1: mid, y1: PAD, x2: mid, y2: PAD + SIZE },
      dashed: econ.thin,
      label: "Social axis: not enough evidence",
      labelX,
      labelY: CENTER,
      rotate: -90,
    });
  } else {
    message = { text: "Not enough evidence on either axis", x: CENTER, y: CENTER };
  }

  let strip: Strip | null = null;
  if (hasStrip && prog) {
    let mark: StripMark | null = null;
    if (present(prog)) {
      mark = {
        point: { cx: STRIP_CENTER, cy: toY(prog.mean), hollow: prog.thin },
        bar: prog.range
          ? { x1: STRIP_CENTER, y1: toY(prog.range[0]), x2: STRIP_CENTER, y2: toY(prog.range[1]) }
          : null,
        runs: runScores(prog).map((v) => ({ cx: STRIP_CENTER, cy: toY(v) })),
        dashed: prog.thin,
      };
    }
    strip = {
      x: STRIP_X,
      y: PAD,
      width: STRIP_W,
      height: SIZE,
      centerX: STRIP_CENTER,
      mark,
      notice: mark === null ? "not enough evidence" : null,
    };
  }

  const summary = summarize(test);
  return {
    viewBox: frame.viewBox,
    width: frame.width,
    height: frame.height,
    square: frame.square,
    quadrants,
    axisLines,
    labels,
    marks,
    point,
    bands,
    message,
    strip,
    legend: legendFor(test, thinAxes),
    summary,
    ariaLabel: `${test.name}. ${summary}`,
  };
}

export const bar = (b: Bar, cls: string): SVGElement =>
  svg("line", { class: cls, x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2 });

export function textEl(l: Label, cls: string): SVGElement {
  const attrs: Record<string, string | number> = { class: cls, x: l.x, y: l.y, "text-anchor": l.anchor };
  if (l.rotate !== 0) attrs["transform"] = `rotate(${l.rotate} ${l.x} ${l.y})`;
  return svg("text", attrs, l.text);
}

function dots(list: Dot[]): SVGElement[] {
  return list.map((d) => svg("circle", { class: "plot-run", cx: d.cx, cy: d.cy, r: 3 }));
}

/** The background, the four quadrants, the frame and the two axis lines. */
export function drawFrame(root: SVGElement, frame: PlotFrame): void {
  root.append(svg("rect", { class: "plot-bg", x: 0, y: 0, width: frame.width, height: frame.height, rx: 6 }));
  for (const q of frame.quadrants) {
    root.append(svg("rect", { class: `plot-quad plot-${q.hue}`, x: q.x, y: q.y, width: q.width, height: q.height }));
  }
  const s = frame.square;
  root.append(svg("rect", { class: "plot-frame", x: s.x, y: s.y, width: s.size, height: s.size }));
  for (const line of frame.axisLines) root.append(bar(line, "plot-axis"));
}

/** Draw the model as an SVG element. It is an image with an aria-label; the table next to it is the text version. */
export function renderPlot(model: PlotModel): SVGElement {
  const root = svg("svg", {
    class: model.strip ? "plot plot-has-strip" : "plot",
    viewBox: model.viewBox,
    role: "img",
    "aria-label": model.ariaLabel,
    focusable: "false",
  });
  drawFrame(root, model);

  if (model.strip) {
    const st = model.strip;
    root.append(svg("rect", { class: "plot-strip", x: st.x, y: st.y, width: st.width, height: st.height }));
    root.append(bar({ x1: st.x, y1: 200, x2: st.x + st.width, y2: 200 }, "plot-axis"));
  }

  for (const band of model.bands) {
    root.append(svg("rect", { class: "plot-band", x: band.x, y: band.y, width: band.width, height: band.height }));
    root.append(bar(band.line, band.dashed ? "plot-bar plot-dashed" : "plot-bar"));
    const attrs: Record<string, string | number> = {
      class: "plot-note",
      x: band.labelX,
      y: band.labelY,
      "text-anchor": "middle",
    };
    if (band.rotate !== 0) attrs["transform"] = `rotate(${band.rotate} ${band.labelX} ${band.labelY})`;
    root.append(svg("text", attrs, band.label));
  }

  for (const mark of model.marks) {
    root.append(...dots(mark.runs));
    if (mark.bar) root.append(bar(mark.bar, mark.dashed ? "plot-bar plot-dashed" : "plot-bar"));
  }
  if (model.point) {
    root.append(
      svg("circle", {
        class: model.point.hollow ? "plot-point plot-hollow" : "plot-point",
        cx: model.point.cx,
        cy: model.point.cy,
        r: 6,
      }),
    );
  }

  if (model.strip?.mark) {
    const m = model.strip.mark;
    root.append(...dots(m.runs));
    if (m.bar) root.append(bar(m.bar, m.dashed ? "plot-bar plot-dashed" : "plot-bar"));
    root.append(
      svg("circle", {
        class: m.point.hollow ? "plot-point plot-hollow" : "plot-point",
        cx: m.point.cx,
        cy: m.point.cy,
        r: 6,
      }),
    );
  }
  if (model.strip?.notice) {
    const st = model.strip;
    root.append(
      textEl({ text: capitalise(st.notice ?? ""), x: st.centerX + 4, y: 200, anchor: "middle", rotate: -90 }, "plot-note"),
    );
  }

  for (const l of model.labels) root.append(textEl(l, "plot-label"));
  if (model.message) {
    root.append(textEl({ ...model.message, anchor: "middle", rotate: 0 }, "plot-message"));
  }
  return root;
}

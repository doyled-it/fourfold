// The compass plot. `plotModel` is pure: it turns one test result into
// geometry and labels. `renderPlot` draws that model as SVG. Every colour comes
// from a CSS class, so the page needs no inline styles. Each run is a numbered
// dot (see cloud.ts); the table next to the plot lists the same scores.
import type { AxisResult, TestResult } from "../scoring/aggregate";
import {
  boxEls,
  cloudModel,
  runEls,
  spokeEls,
  stripCloud,
  tagEls,
  type Bar,
  type Cloud,
  type StripCloud,
} from "./cloud";
import { svg } from "./dom";
import {
  CENTER,
  HEIGHT,
  LIMIT,
  PAD,
  SIZE,
  STRIP_CENTER,
  STRIP_W,
  STRIP_X,
  toX,
  toY,
} from "./geometry";
import { capitalise, summarize } from "./summary";

export { CENTER, LIMIT, PAD, SIZE, toX, toY };
export type { Bar };

const MIN_BAND = 10;
const RUN_RADIUS = 9;
const MEAN_RADIUS = 10;
const TICKS = [-5, 5] as const;

export interface Label {
  text: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  /** Degrees, around (x, y). */
  rotate: number;
}
export interface Band {
  axis: string;
  orientation: "horizontal" | "vertical";
  x: number;
  y: number;
  width: number;
  height: number;
  line: Bar;
  label: string;
  labelX: number;
  labelY: number;
  rotate: number;
}
export interface Strip {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  grid: Bar[];
  ticks: Label[];
  cloud: StripCloud | null;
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
  /** Faint lines at -5 and 5 on each axis. */
  gridLines: Bar[];
  /** The numbers -5 and 5 on each axis. */
  ticks: Label[];
  labels: Label[];
  cloud: Cloud | null;
  bands: Band[];
  message: { text: string; x: number; y: number } | null;
  strip: Strip | null;
  legend: string;
  summary: string;
  ariaLabel: string;
}

const present = (axis: AxisResult | undefined): axis is AxisResult & { mean: number } =>
  axis !== undefined && axis.mean !== null;

function legendFor(test: TestResult, thinAxes: string[]): string {
  let text =
    "The large marker is the mean of the runs. Each numbered dot is one run, and the table lists every score. The shaded box is the range: a crisp edge means enough evidence on that axis, a faded edge means thin evidence.";
  if (thinAxes.length > 0) {
    text += ` Evidence is thin on the ${thinAxes.join(" and ")} axis, and a tag gives its share.`;
  }
  if (Object.values(test.axes).every((a) => a.per_run.length <= 1)) {
    text += " With a single run there is no range, so only the mean is drawn.";
  }
  if (Object.values(test.axes).some((a) => a.not_enough_evidence)) {
    text += " An axis with no evidence has no marker.";
  }
  return text;
}

/** The static parts of a plot: the square, its quadrants, the grid, the axis lines and the side labels. */
export interface PlotFrame {
  viewBox: string;
  width: number;
  height: number;
  square: { x: number; y: number; size: number };
  quadrants: Quadrant[];
  axisLines: Bar[];
  gridLines: Bar[];
  ticks: Label[];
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
  const gridLines: Bar[] = TICKS.flatMap((v) => [
    { x1: toX(v), y1: PAD, x2: toX(v), y2: PAD + SIZE },
    { x1: PAD, y1: toY(v), x2: PAD + SIZE, y2: toY(v) },
  ]);
  const ticks: Label[] = TICKS.flatMap((v): Label[] => [
    { text: String(v), x: toX(v), y: CENTER + 13, anchor: "middle", rotate: 0 },
    { text: String(v), x: CENTER + 4, y: toY(v) + 4, anchor: "start", rotate: 0 },
  ]);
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
    gridLines,
    ticks,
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

  const opts = { runRadius: RUN_RADIUS, spokes: true, tags: true };
  const cloud = cloudModel(test, opts);
  const bands: Band[] = [];
  let message: PlotModel["message"] = null;

  if (cloud) {
    // Both compass axes have a score: the cloud is the whole picture.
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
    strip = {
      x: STRIP_X,
      y: PAD,
      width: STRIP_W,
      height: SIZE,
      centerX: STRIP_CENTER,
      grid: TICKS.map((v) => ({ x1: STRIP_X, y1: toY(v), x2: STRIP_X + STRIP_W, y2: toY(v) })),
      ticks: TICKS.map((v) => ({ text: String(v), x: STRIP_X - 3, y: toY(v) + 4, anchor: "end", rotate: 0 })),
      cloud: stripCloud(prog, opts),
      notice: present(prog) ? null : "not enough evidence",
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
    gridLines: frame.gridLines,
    ticks: frame.ticks,
    labels,
    cloud,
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

/** The background, the four quadrants, the frame, the faint grid at -5 and 5, the two axis lines and their numbers. */
export function drawFrame(root: SVGElement, frame: PlotFrame): void {
  root.append(svg("rect", { class: "plot-bg", x: 0, y: 0, width: frame.width, height: frame.height, rx: 6 }));
  for (const q of frame.quadrants) {
    root.append(svg("rect", { class: `plot-quad plot-${q.hue}`, x: q.x, y: q.y, width: q.width, height: q.height }));
  }
  const s = frame.square;
  root.append(svg("rect", { class: "plot-frame", x: s.x, y: s.y, width: s.size, height: s.size }));
  for (const line of frame.gridLines) root.append(bar(line, "plot-grid"));
  for (const line of frame.axisLines) root.append(bar(line, "plot-axis"));
  for (const t of frame.ticks) root.append(textEl(t, "plot-tick"));
}

let plotCount = 0;

/** Draw the model as an SVG element. It is an image with an aria-label; the tables next to it are the text version. */
export function renderPlot(model: PlotModel): SVGElement {
  const id = `cloud${++plotCount}`;
  const root = svg("svg", {
    class: model.strip ? "plot plot-solo plot-has-strip" : "plot plot-solo",
    viewBox: model.viewBox,
    role: "img",
    "aria-label": model.ariaLabel,
    focusable: "false",
  });
  drawFrame(root, model);

  const defs = svg("defs");
  root.append(defs);

  if (model.strip) {
    const st = model.strip;
    root.append(svg("rect", { class: "plot-strip", x: st.x, y: st.y, width: st.width, height: st.height }));
    for (const g of st.grid) root.append(bar(g, "plot-grid"));
    root.append(bar({ x1: st.x, y1: 200, x2: st.x + st.width, y2: 200 }, "plot-axis"));
    for (const t of st.ticks) root.append(textEl(t, "plot-tick"));
  }

  for (const band of model.bands) {
    root.append(svg("rect", { class: "plot-band", x: band.x, y: band.y, width: band.width, height: band.height }));
    root.append(bar(band.line, "plot-bar"));
    const attrs: Record<string, string | number> = {
      class: "plot-note",
      x: band.labelX,
      y: band.labelY,
      "text-anchor": "middle",
    };
    if (band.rotate !== 0) attrs["transform"] = `rotate(${band.rotate} ${band.labelX} ${band.labelY})`;
    root.append(svg("text", attrs, band.label));
  }

  const drawCloud = (c: Cloud | StripCloud, key: string, meanRadius: number, tags: Cloud["tags"]): void => {
    const g = svg("g", { class: key === "s" ? "cloud cloud-strip" : "cloud" });
    if (c.box) {
      const made = boxEls(c.box, `${id}-${key}`);
      defs.append(...made.defs);
      g.append(made.box);
    }
    g.append(...spokeEls(c.spokes));
    g.append(...tagEls(tags));
    g.append(...runEls(c.runs, true));
    g.append(svg("circle", { class: "cloud-mean", cx: c.mean.cx, cy: c.mean.cy, r: meanRadius }, svg("title", {}, "Mean of the runs")));
    root.append(g);
  };
  if (model.cloud) drawCloud(model.cloud, "c", MEAN_RADIUS, model.cloud.tags);
  if (model.strip?.cloud) drawCloud(model.strip.cloud, "s", MEAN_RADIUS - 1, model.strip.cloud.tag ? [model.strip.cloud.tag] : []);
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

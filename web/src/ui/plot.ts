// The compass plot. `plotModel` is pure: it turns one test result into
// geometry and labels. `renderPlot` draws that model as SVG. Every colour comes
// from a CSS class, so the page needs no inline styles. Each run is a numbered
// dot (see cloud.ts); the table next to the plot lists the same scores.
import type { AxisResult, TestResult } from "../scoring/aggregate";
import type { DirectTestResult } from "../scoring/direct";
import { hasPoint } from "../scoring/point";
import { noPointText } from "./missing";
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
import { directPlotModel, type DirectPlotModel } from "./directPlot";
import { h, svg } from "./dom";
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
import { methodMarker } from "./methodMarker";
import { capitalise, summarize, thinSentence } from "./summary";

export { CENTER, LIMIT, PAD, SIZE, toX, toY };
export type { Bar };

const MIN_BAND = 10;
const RUN_RADIUS = 9;
const MEAN_RADIUS = 10;
const TICKS = [-5, 5] as const;
/** The no-evidence message sits above the centre line; the tick numbers sit just below it. */
const MESSAGE_Y = CENTER - 14;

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
  /** The test name and the thin-evidence sentence, for the accessible name of the mean marker. */
  name: string;
  thin: string | null;
  /** Direct placement, when the result has it. Null draws the plot exactly as before. */
  direct: DirectPlotModel | null;
  /** What the questionnaire lacks when direct placement is also shown: says which method still has a point. */
  notes: string[];
}

/** Which method's marker is pressed, or none. */
export type MethodSelection = "questionnaire" | "direct" | null;
export type PlotView = "both" | "questionnaire" | "direct";

const present = (axis: AxisResult | undefined): axis is AxisResult & { mean: number } =>
  axis !== undefined && hasPoint(axis);

function legendFor(test: TestResult, thinAxes: string[]): string {
  let text =
    "The large marker is the mean of the runs, and the table lists every score. Select the marker to see each run as a numbered dot and the range as a shaded box: a crisp box edge means enough evidence on that axis, a faded edge means thin evidence.";
  if (thinAxes.length > 0) {
    text += ` Evidence is thin on the ${thinAxes.join(" and ")} axis, and a tag gives its share when the runs are shown.`;
  }
  if (Object.values(test.axes).every((a) => a.per_run.length <= 1)) {
    text += " With a single run there is no range, so only the mean is drawn.";
  }
  if (Object.values(test.axes).some((a) => a.not_enough_evidence)) {
    text += " An axis with not enough evidence has no marker.";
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

/** The legend when the plot has both methods. */
export const METHODS_LEGEND =
  "Solid marker: questionnaire. Marker with a cut-out centre: direct placement. A line joins the two results for one text, and its length is the gap between the methods. Select a marker to see its range: for the questionnaire also each run as a numbered dot, for direct placement the number of passages scored. A crisp box edge means enough evidence, a faded edge means thin evidence.";

export function plotModel(test: TestResult, directTest: DirectTestResult | null = null): PlotModel {
  const econ = test.axes["economic"];
  const social = test.axes["social"];
  const prog = test.axes["progressive"];
  const hasStrip = prog !== undefined;
  const frame = plotFrame(hasStrip);
  const { quadrants, axisLines, labels } = frame;

  const thinAxes: string[] = [];
  for (const [name, a] of Object.entries(test.axes)) if (a.thin && hasPoint(a)) thinAxes.push(name);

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
    message = { text: "Not enough evidence on either axis", x: CENTER, y: MESSAGE_Y };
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
  const direct = directTest
    ? directPlotModel(directTest, test.name, Object.keys(test.axes), cloud?.mean ?? null, strip?.cloud?.mean ?? null, hasStrip)
    : null;
  // With direct placement shown, the message must not claim the whole plot has no
  // evidence: name the questionnaire's gap and say whether direct placement has a point.
  const notes: string[] = [];
  if (direct && !cloud) {
    const gap = noPointText("questionnaire", test.axes);
    if (gap !== null) {
      if (message) message = { ...message, text: "No questionnaire point" };
      notes.push(`${capitalise(gap)}${direct.compass ? "; direct placement still has a point" : ""}.`);
    }
  }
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
    legend: direct ? METHODS_LEGEND : legendFor(test, thinAxes),
    summary,
    ariaLabel: `${test.name}. ${summary}`,
    name: test.name,
    thin: thinSentence(test),
    direct,
    notes,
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

/** The line under the plot that tells people the markers can be selected. */
export const PLOT_HINT = "Select a marker to see its runs";
export const PLOT_HINT_METHODS = "Select a marker to see its range";

export interface PlotOptions {
  /** Show the range box, the numbered run dots and the thin-evidence tag. Off by default: only the mean is drawn. */
  open?: boolean;
  /** Which method's marker is pressed. Takes the place of `open` when given. */
  selected?: MethodSelection;
  /** Which markers to draw when the plot has both methods. Ignored without a direct result. */
  view?: PlotView;
}

/**
 * A mean marker that can be pressed: a large invisible circle to hit, the visible mean, and a ring that shows
 * keyboard focus. The first one on the plot is the keyboard stop and carries the accessible name; the others
 * (the progressive side bar) do the same thing for a pointer.
 */
function meanButton(
  c: { cx: number; cy: number },
  r: number,
  extra: { label: string; open: boolean; stop: boolean; method: "questionnaire" | "direct"; marked: boolean },
): SVGElement {
  const attrs: Record<string, string | number> = { class: "cloud-mean-g", "data-mean": "", "data-method": extra.method };
  if (extra.stop) {
    attrs["role"] = "button";
    attrs["tabindex"] = 0;
    attrs["aria-pressed"] = extra.open ? "true" : "false";
    attrs["aria-label"] = extra.label;
  } else {
    attrs["aria-hidden"] = "true";
  }
  // The wide hit circle is only for finding a small marker. Open, it would sit over the run dots next to the mean.
  const hit = extra.open ? [] : [svg("circle", { class: "cloud-mean-hit", cx: c.cx, cy: c.cy, r: Math.max(r + 8, 18) })];
  const mark = extra.marked
    ? methodMarker("circle", c.cx, c.cy, r, extra.method)
    : svg("circle", { class: "cloud-mean", cx: c.cx, cy: c.cy, r }, svg("title", {}, "Mean of the runs"));
  if (extra.marked) mark.append(svg("title", {}, extra.method === "direct" ? "Direct placement" : "Questionnaire, mean of the runs"));
  return svg("g", attrs, ...hit, svg("circle", { class: "cloud-ring", cx: c.cx, cy: c.cy, r: r + 5 }), mark);
}

/** Draw the model as an SVG element. The mean markers can be pressed; the tables next to the plot are the text version. */
export function renderPlot(model: PlotModel, options: PlotOptions = {}): SVGElement {
  const dm = model.direct;
  const selected: MethodSelection = options.selected !== undefined ? options.selected : options.open ? "questionnaire" : null;
  const view: PlotView = dm ? (options.view ?? "both") : "both";
  const showQ = view !== "direct";
  const showD = dm !== null && view !== "questionnaire";
  const id = `cloud${++plotCount}`;
  const root = svg("svg", {
    class: `${model.strip ? "plot plot-solo plot-has-strip" : "plot plot-solo"}${selected !== null ? " is-open" : ""}`,
    viewBox: model.viewBox,
    role: "group",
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

  if (dm && showQ && showD) {
    const gap = "Questionnaire and direct placement for this text: the length of this line is the gap between the methods.";
    for (const c of [dm.connector, dm.stripConnector]) {
      if (c) root.append(svg("line", { class: "method-connector", x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2 }, svg("title", {}, gap)));
    }
  }

  const qOpen = selected === "questionnaire";
  const dOpen = selected === "direct";
  const qLabel = dm
    ? `${model.name}, questionnaire: ${model.summary}.${model.thin === null ? "" : ` ${model.thin}`} Marker is solid. Press to ${qOpen ? "hide" : "show"} its range and each run.`
    : `${model.name}: ${model.summary}.${model.thin === null ? "" : ` ${model.thin}`} Press to ${qOpen ? "hide" : "show"} its runs.`;
  const dLabel = dm ? `${dm.name} Press to ${dOpen ? "hide" : "show"} its range.` : "";

  let stop = true;
  const drawCloud = (c: Cloud | StripCloud, key: string, meanRadius: number, tags: Cloud["tags"]): void => {
    const g = svg("g", { class: key === "s" ? "cloud cloud-strip" : "cloud" });
    if (qOpen) {
      if (c.box) {
        const made = boxEls(c.box, `${id}-${key}`);
        defs.append(...made.defs);
        g.append(made.box);
      }
      g.append(...spokeEls(c.spokes));
      g.append(...tagEls(tags));
      g.append(...runEls(c.runs, true));
    }
    g.append(meanButton(c.mean, meanRadius, { label: qLabel, open: qOpen, stop, method: "questionnaire", marked: dm !== null }));
    stop = false;
    root.append(g);
  };
  if (showQ) {
    if (model.cloud) drawCloud(model.cloud, "c", MEAN_RADIUS, model.cloud.tags);
    if (model.strip?.cloud) drawCloud(model.strip.cloud, "s", MEAN_RADIUS - 1, model.strip.cloud.tag ? [model.strip.cloud.tag] : []);
  }

  if (dm && showD) {
    let dStop = true;
    const drawDirect = (m: NonNullable<DirectPlotModel["compass"]>, key: string, radius: number): void => {
      const g = svg("g", { class: key === "s" ? "cloud cloud-strip cloud-direct" : "cloud cloud-direct" });
      if (dOpen) {
        if (m.box) {
          const made = boxEls(m.box, `${id}-d${key}`);
          defs.append(...made.defs);
          g.append(made.box);
        }
        g.append(...tagEls(m.tags));
      }
      g.append(meanButton(m.mean, radius, { label: dLabel, open: dOpen, stop: dStop, method: "direct", marked: true }));
      dStop = false;
      root.append(g);
    };
    if (dm.compass) drawDirect(dm.compass, "c", MEAN_RADIUS);
    if (dm.strip) drawDirect(dm.strip, "s", MEAN_RADIUS - 1);
  }

  if (dm && showQ && showD) {
    for (const l of dm.labels) root.append(textEl({ ...l, rotate: 0 }, "plot-method-label"));
  }

  if (model.strip?.notice && showQ) {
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

/**
 * The plot on the page: the drawing and the hint under it. Nothing but the mean is drawn until a marker is
 * pressed (click, tap, or Enter or Space when it has focus). Pressing it again, pressing Escape, or pressing
 * empty plot space hides the runs again.
 */
const escapeWatchers = new WeakMap<Element, (e: Event) => void>();

/**
 * While a result is open, Escape closes it wherever focus is. Pressing a run dot or a tag moves focus to the page,
 * so a listener on the plot alone would miss it. The listener is removed when the result closes or the plot leaves the page.
 */
export function watchEscape(holder: Element, active: boolean, close: () => void): void {
  const doc = holder.ownerDocument;
  const previous = escapeWatchers.get(holder);
  if (previous) {
    doc.removeEventListener("keydown", previous);
    escapeWatchers.delete(holder);
  }
  if (!active) return;
  const onKey = (e: Event): void => {
    if (!holder.isConnected) {
      doc.removeEventListener("keydown", onKey);
      escapeWatchers.delete(holder);
    } else if ((e as KeyboardEvent).key === "Escape") close();
  };
  escapeWatchers.set(holder, onKey);
  doc.addEventListener("keydown", onKey);
}

/** What an open result draws. Pressing any of it keeps the result open; the rest of the plot closes it. */
const DETAIL = ".cloud-run, .cloud-box, .cloud-spoke, .cloud-tag";

export function mountPlot(model: PlotModel, options: { view?: PlotView } = {}): HTMLElement {
  const view = options.view ?? "both";
  let selected: MethodSelection = null;
  let current = renderPlot(model, { selected, view });
  const holder = h("div", { class: "plot-holder" }, current, h("p", { class: "plot-hint" }, model.direct ? PLOT_HINT_METHODS : PLOT_HINT));
  const set = (next: MethodSelection, focus = false): void => {
    if (next === selected) return;
    const hadFocus = focus || (typeof document !== "undefined" && current.contains(document.activeElement));
    selected = next;
    watchEscape(holder, selected !== null, () => set(null));
    const fresh = renderPlot(model, { selected, view });
    current.replaceWith(fresh);
    current = fresh;
    if (hadFocus) {
      const want = next ?? "questionnaire";
      const target = fresh.querySelector(`[role="button"][data-method="${want}"]`) ?? fresh.querySelector('[role="button"]');
      (target as SVGElement | null)?.focus();
    }
  };
  const methodOf = (el: Element): "questionnaire" | "direct" =>
    el.closest("[data-mean]")?.getAttribute("data-method") === "direct" ? "direct" : "questionnaire";
  holder.addEventListener("click", (e) => {
    const t = e.target as Element | null;
    if (!t || !current.contains(t)) return;
    if (t.closest("[data-mean]")) {
      const m = methodOf(t);
      set(selected === m ? null : m, true);
    } else if (!t.closest(DETAIL)) set(null);
  });
  holder.addEventListener("keydown", (e) => {
    const k = e as KeyboardEvent;
    const t = k.target as Element | null;
    if ((k.key === "Enter" || k.key === " ") && t?.closest?.("[data-mean]")) {
      k.preventDefault();
      const m = methodOf(t);
      set(selected === m ? null : m);
    } else if (k.key === "Escape" && selected !== null) {
      set(null);
    }
  });
  return holder;
}

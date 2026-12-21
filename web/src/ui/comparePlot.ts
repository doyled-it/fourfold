// The comparison plot. `compareModel` is pure: it turns the sets that have the
// chosen test into marker geometry and label positions, reusing `plotModel` for
// the single-set rules (null axes with no point). Each set is a run cloud, as
// in the single plot (see cloud.ts), but only the mean marker and its label are
// drawn until a marker is selected; then that one set shows its range box,
// numbered run dots and thin-evidence tag. `renderCompare` draws the model for
// the chosen open set; `exportCompareSvg` builds the standalone file of what is
// shown. Sets are told apart by colour, marker shape and a direct text label.
import palette from "../../../assets/brand/palette.json";
import type { TestResult } from "../scoring/aggregate";
import { boxEls, cloudModel, runEls, spokeEls, tagEls, type Bar, type Cloud, type CloudBox, type RunDot } from "./cloud";
import { h, svg } from "./dom";
import { PAD, SIZE, bar, drawFrame, plotFrame, plotModel, textEl, toX, toY, watchEscape, type PlotFrame } from "./plot";
import series from "./series.json";
import { formatScore, summarize, thinSentence } from "./summary";

export type Shape = "circle" | "square" | "diamond" | "triangle" | "triangle-down" | "plus" | "pentagon" | "hexagon";
export const SHAPES: readonly Shape[] = ["circle", "square", "diamond", "triangle", "triangle-down", "plus", "pentagon", "hexagon"];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const R = 7; // marker radius in viewBox units
const FONT = 15;
const LABEL_H = 18;
const BAND_LABEL_NAME = 12;
const POINT_LABEL_NAME = 16;
const STRIP_Y = 424;
const STRIP_H = 44;
const ROW_PITCH = 20;
const STRIP_ROWS_Y = STRIP_Y + STRIP_H + 10;
const BOUNDS: Rect = { x: PAD + 2, y: PAD + 2, w: SIZE - 4, h: SIZE - 4 };

export const seriesColours = (theme: "light" | "dark"): readonly string[] => series[theme];

export interface SeriesInput {
  id: number;
  /** Colour and marker slot, 0 to 7. */
  slot: number;
  name: string;
  /** The set's result for the chosen test, or undefined when the set does not have that test. */
  test: TestResult | undefined;
  visible: boolean;
}

export interface PlacedLabel {
  text: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  rotate: number;
  /** A thin line from the marker to the label, when the label had to move away. */
  leader: Bar | null;
  box: Rect;
}
export interface BandMark {
  rect: Rect;
  line: Bar;
  label: PlacedLabel;
}
export interface StripEntry {
  cx: number;
  cy: number;
  /** The range along the strip, faded at both ends when the evidence is thin. */
  box: CloudBox | null;
  runs: RunDot[];
  label: PlacedLabel;
}
export interface SeriesMarks {
  id: number;
  slot: number;
  name: string;
  shape: Shape;
  point: { cx: number; cy: number } | null;
  /** The runs, spokes, range box and thin-evidence tags of the set. */
  cloud: Cloud | null;
  bands: BandMark[];
  label: PlacedLabel | null;
  strip: StripEntry | null;
  /** True when neither compass axis has a value. */
  noEvidence: boolean;
  /** The scores in words, and the thin-evidence sentence, for the marker's accessible name. */
  summary: string;
  thin: string | null;
}
export interface MissingRow {
  id: number;
  slot: number;
  shape: Shape;
  text: string;
  glyph: { cx: number; cy: number };
  x: number;
  y: number;
}
export interface StripBlock {
  rect: Rect;
  zeroX: number;
  ends: { text: string; x: number; y: number; anchor: "start" | "end" }[];
  missing: MissingRow[];
}
export interface LegendItem {
  id: number;
  slot: number;
  name: string;
  shape: Shape;
  visible: boolean;
  hasData: boolean;
  note: string | null;
}
export interface CompareModel {
  frame: PlotFrame;
  viewBox: string;
  width: number;
  height: number;
  series: SeriesMarks[];
  strip: StripBlock | null;
  legend: LegendItem[];
  legendText: string;
  notes: string[];
  ariaLabel: string;
  empty: string | null;
}

// ------------------------------------------------------------------ geometry

export type MarkerGeometry = { kind: "circle"; cx: number; cy: number; r: number } | { kind: "polygon"; points: string };

const fmt = (n: number): string => String(Math.round(n * 100) / 100);
const poly = (pts: [number, number][]): MarkerGeometry => ({ kind: "polygon", points: pts.map(([x, y]) => `${fmt(x)},${fmt(y)}`).join(" ") });
const regular = (cx: number, cy: number, r: number, sides: number): [number, number][] =>
  Array.from({ length: sides }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / sides;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });

/** The outline of a marker centred on (cx, cy). Every shape fits in a circle of about 1.2 r. */
export function markerGeometry(shape: Shape, cx: number, cy: number, r: number): MarkerGeometry {
  switch (shape) {
    case "circle":
      return { kind: "circle", cx, cy, r };
    case "square": {
      const s = r * 0.9;
      return poly([[cx - s, cy - s], [cx + s, cy - s], [cx + s, cy + s], [cx - s, cy + s]]);
    }
    case "diamond": {
      const s = r * 1.2;
      return poly([[cx, cy - s], [cx + s, cy], [cx, cy + s], [cx - s, cy]]);
    }
    case "triangle": {
      const s = r * 1.15;
      return poly([[cx, cy - s], [cx + s, cy + s * 0.8], [cx - s, cy + s * 0.8]]);
    }
    case "triangle-down": {
      const s = r * 1.15;
      return poly([[cx, cy + s], [cx + s, cy - s * 0.8], [cx - s, cy - s * 0.8]]);
    }
    case "plus": {
      const a = r * 1.1;
      const b = r * 0.4;
      return poly([
        [cx - b, cy - a], [cx + b, cy - a], [cx + b, cy - b], [cx + a, cy - b], [cx + a, cy + b], [cx + b, cy + b],
        [cx + b, cy + a], [cx - b, cy + a], [cx - b, cy + b], [cx - a, cy + b], [cx - a, cy - b], [cx - b, cy - b],
      ]);
    }
    case "pentagon":
      return poly(regular(cx, cy, r * 1.15, 5));
    case "hexagon":
      return poly(regular(cx, cy, r * 1.1, 6));
  }
}

const shapeFor = (slot: number): Shape => SHAPES[slot % SHAPES.length] ?? "circle";
const codePoints = (s: string): string[] => Array.from(s);
/** At most `max` characters, ending in an ellipsis when shortened. */
export function shorten(name: string, max: number): string {
  const chars = codePoints(name);
  return chars.length <= max ? name : `${chars.slice(0, max - 1).join("").trimEnd()}…`;
}
const textWidth = (text: string): number => codePoints(text).length * FONT * 0.58 + 4;

const overlap = (a: Rect, b: Rect, pad = 2): number => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + pad;
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + pad;
  return w > 0 && h > 0 ? w * h : 0;
};
const outside = (r: Rect, bounds: Rect): number => {
  const inside = Math.max(0, Math.min(r.x + r.w, bounds.x + bounds.w) - Math.max(r.x, bounds.x)) *
    Math.max(0, Math.min(r.y + r.h, bounds.y + bounds.h) - Math.max(r.y, bounds.y));
  return Math.max(0, r.w * r.h - inside);
};

interface Candidate {
  box: Rect;
  anchor: "start" | "middle" | "end";
  rotate: number;
  tx: number;
  ty: number;
  leader: Bar | null;
}

function textPoint(box: Rect, anchor: Candidate["anchor"]): { tx: number; ty: number } {
  const tx = anchor === "start" ? box.x + 2 : anchor === "end" ? box.x + box.w - 2 : box.x + box.w / 2;
  return { tx, ty: box.y + 14 };
}

/** The first candidate that touches nothing, else the one that touches least. */
function pick(cands: Candidate[], taken: Rect[], bounds: Rect): Candidate {
  let best = cands[0] as Candidate;
  let bestCost = Infinity;
  for (const c of cands) {
    const cost = taken.reduce((sum, t) => sum + overlap(c.box, t), 0) + outside(c.box, bounds) * 50;
    if (cost < 1e-6) return c;
    if (cost < bestCost) {
      best = c;
      bestCost = cost;
    }
  }
  return best;
}

function leaderTo(cx: number, cy: number, box: Rect): Bar | null {
  const nx = Math.max(box.x, Math.min(cx, box.x + box.w));
  const ny = Math.max(box.y, Math.min(cy, box.y + box.h));
  const dx = nx - cx;
  const dy = ny - cy;
  const len = Math.hypot(dx, dy);
  if (len < R + 6) return null;
  return { x1: cx + (dx / len) * (R + 1), y1: cy + (dy / len) * (R + 1), x2: nx, y2: ny };
}

/** Directions to try, in degrees clockwise from east: the eight compass points, then the eight between them. */
const ANGLES = [0, 180, 270, 90, 315, 45, 225, 135, 292.5, 337.5, 22.5, 67.5, 112.5, 157.5, 202.5, 247.5];
const RINGS = [R + 4, R + 20, R + 38, R + 58, R + 82, R + 108];

/** Positions around a point, near first, then further out with a leader line. */
function pointCandidates(cx: number, cy: number, text: string): Candidate[] {
  const w = textWidth(text);
  const h = LABEL_H;
  const out: Candidate[] = [];
  for (const d of RINGS) {
    for (const deg of ANGLES) {
      const rad = (deg * Math.PI) / 180;
      const dx = Math.cos(rad);
      const dy = Math.sin(rad);
      const px = cx + dx * d;
      const py = cy + dy * d;
      const anchor: Candidate["anchor"] = dx > 0.35 ? "start" : dx < -0.35 ? "end" : "middle";
      const x = anchor === "start" ? px : anchor === "end" ? px - w : px - w / 2;
      const y = dy < -0.35 ? py - h : dy > 0.35 ? py : py - h / 2;
      const box = { x, y, w, h };
      out.push({ box, anchor, rotate: 0, ...textPoint(box, anchor), leader: d > R + 6 ? leaderTo(cx, cy, box) : null });
    }
  }
  return out;
}

function bandCandidates(orientation: "horizontal" | "vertical", rect: Rect, text: string): Candidate[] {
  const out: Candidate[] = [];
  const step = LABEL_H + 2;
  if (orientation === "horizontal") {
    const w = textWidth(text);
    for (let k = 0; k < 4; k++) {
      for (const y of [rect.y - LABEL_H - 1 - k * step, rect.y + rect.h + 1 + k * step]) {
        for (const x of [PAD + 4, PAD + SIZE - w - 4]) {
          const box = { x, y, w, h: LABEL_H };
          out.push({ box, anchor: "start", rotate: 0, tx: box.x + 2, ty: box.y + 14, leader: null });
        }
      }
    }
  } else {
    const h = textWidth(text);
    for (let k = 0; k < 4; k++) {
      for (const x of [rect.x - LABEL_H - 1 - k * step, rect.x + rect.w + 1 + k * step]) {
        for (const y of [PAD + SIZE / 2 - h / 2, PAD + 4, PAD + SIZE - h - 4]) {
          const box = { x, y, w: LABEL_H, h };
          out.push({ box, anchor: "middle", rotate: -90, tx: box.x + 14, ty: box.y + h / 2, leader: null });
        }
      }
    }
  }
  return out;
}

const placed = (text: string, c: Candidate): PlacedLabel => ({ text, x: c.tx, y: c.ty, anchor: c.anchor, rotate: c.rotate, leader: c.leader, box: c.box });

// --------------------------------------------------------------------- model

const BASE_TEXT = "Each set has its own colour, marker shape and name. The marker is the mean of the runs.";
const SELECT_TEXT =
  " Select a marker to see its runs as numbered dots and its range as a shaded box: a crisp box edge means enough evidence on that axis; a faded edge means thin evidence.";
const OPEN_TEXT = " The numbered dots are the runs and the shaded box is the range: a crisp box edge means enough evidence on that axis; a faded edge means thin evidence.";
const NO_EVIDENCE_TEXT = " A set with no evidence on an axis has no marker for it.";
const STRIP_TEXT = " The strip under the square shows the progressive axis, from conservative on the left to progressive on the right.";
/** The line under the plot that tells people the markers can be selected. */
export const COMPARE_HINT = "Select a marker to see its runs";
const RUN_RADIUS = 9;
const STRIP_RUN_RADIUS = 3.5;

export function compareModel(inputs: SeriesInput[], testKey: string): CompareModel {
  const withData = inputs.filter((i): i is SeriesInput & { test: TestResult } => i.test !== undefined);
  const hasStrip = withData.some((i) => i.test.axes["progressive"] !== undefined);
  const drawn = withData.filter((i) => i.visible);
  const baseFrame = plotFrame(false);

  const marks: SeriesMarks[] = drawn.map((i) => {
    const m = plotModel(i.test);
    const cloud = cloudModel(i.test, { runRadius: RUN_RADIUS, spokes: true, tags: true, name: i.name });
    return {
      id: i.id,
      slot: i.slot,
      name: i.name,
      shape: shapeFor(i.slot),
      point: cloud ? cloud.mean : null,
      cloud,
      bands: [],
      label: null,
      strip: null,
      noEvidence: m.message !== null,
      summary: summarize(i.test),
      thin: thinSentence(i.test),
    };
  });

  // Labels next to the markers. Reading order keeps the result stable.
  const taken: Rect[] = [];
  for (const s of marks) {
    if (s.point) taken.push({ x: s.point.cx - R - 2, y: s.point.cy - R - 2, w: 2 * R + 4, h: 2 * R + 4 });
  }
  const byPosition = marks.filter((s) => s.point).sort((a, b) => (a.point?.cy ?? 0) - (b.point?.cy ?? 0) || (a.point?.cx ?? 0) - (b.point?.cx ?? 0) || a.id - b.id);
  for (const s of byPosition) {
    const p = s.point as { cx: number; cy: number };
    const text = shorten(s.name, POINT_LABEL_NAME);
    const c = pick(pointCandidates(p.cx, p.cy, text), taken, BOUNDS);
    s.label = placed(text, c);
    taken.push(c.box);
  }

  // Labelled bands for sets with one compass axis missing.
  for (const s of marks) {
    const input = drawn.find((i) => i.id === s.id);
    if (!input) continue;
    for (const b of plotModel(input.test).bands) {
      const rect = { x: b.x, y: b.y, w: b.width, h: b.height };
      const text = `${shorten(s.name, BAND_LABEL_NAME)}: no ${b.axis} evidence`;
      const c = pick(bandCandidates(b.orientation, rect, text), taken, BOUNDS);
      taken.push(c.box);
      s.bands.push({ rect, line: b.line, label: placed(text, c) });
    }
  }

  // The progressive strip, laid out under the square so every label stays horizontal.
  let strip: StripBlock | null = null;
  let height = baseFrame.height;
  if (hasStrip) {
    const midY = STRIP_Y + STRIP_H / 2;
    type Entry = { s: SeriesMarks; mean: number; range: [number, number] | null; thin: boolean; per_run: (number | null)[]; share: number };
    const entries: Entry[] = [];
    const missing: MissingRow[] = [];
    for (const s of marks) {
      const prog = drawn.find((i) => i.id === s.id)?.test.axes["progressive"];
      if (!prog) continue;
      if (prog.mean === null) {
        s.strip = null;
        missing.push({ id: s.id, slot: s.slot, shape: s.shape, text: "", glyph: { cx: 0, cy: 0 }, x: 0, y: 0 });
      } else {
        entries.push({ s, mean: prog.mean, range: prog.range, thin: prog.thin, per_run: prog.per_run, share: prog.evidence_share });
      }
    }
    entries.sort((a, b) => a.mean - b.mean || a.s.id - b.s.id);
    const lanes: { cx: number; lane: number }[] = [];
    const rows: Rect[][] = [];
    for (const e of entries) {
      const cx = toX(e.mean);
      const free = [0, -8, 8].find((lane) => lanes.every((l) => l.lane !== lane || Math.abs(l.cx - cx) >= 16));
      const lane = free ?? [0, -8, 8][lanes.length % 3] ?? 0;
      lanes.push({ cx, lane });
      const cy = midY + lane;
      const text = shorten(e.s.name, POINT_LABEL_NAME);
      const w = textWidth(text);
      const x = Math.max(PAD, Math.min(PAD + SIZE - w, cx - 4));
      const asBox = { x: x - 4, w: w + 8 };
      const clashes = (r: number): boolean => (rows[r] ?? []).some((b) => asBox.x < b.x + b.w && b.x < asBox.x + asBox.w);
      // A row is free when nothing in it overlaps and the straight drop from the marker crosses no earlier label.
      const crossed = (r: number): boolean => rows.slice(0, r).some((row) => row.some((b) => cx >= b.x && cx <= b.x + b.w));
      let r = 0;
      while (r < 8 && (clashes(r) || crossed(r))) r++;
      if (r >= 8) {
        r = 0;
        while (r < 8 && clashes(r)) r++;
      }
      const box = { x, y: STRIP_ROWS_Y + r * ROW_PITCH, w, h: LABEL_H };
      (rows[r] ??= []).push(box);
      const leader = leaderTo(cx, cy, box);
      const label: PlacedLabel = { text, x: box.x + 2, y: box.y + 14, anchor: "start", rotate: 0, leader, box };
      const barH = 10;
      let rangeBox: CloudBox | null = null;
      if (e.range) {
        const x0 = toX(Math.min(e.range[0], e.range[1]));
        const x1 = toX(Math.max(e.range[0], e.range[1]));
        const w = Math.max(x1 - x0, 8);
        const x = Math.min(x0, PAD + SIZE - w);
        const y = cy - barH / 2;
        const edges: CloudBox["edges"] = [
          { side: "top", x1: x, y1: y, x2: x + w, y2: y },
          { side: "bottom", x1: x, y1: y + barH, x2: x + w, y2: y + barH },
        ];
        if (!e.thin) edges.push({ side: "left", x1: x, y1: y, x2: x, y2: y + barH }, { side: "right", x1: x + w, y1: y, x2: x + w, y2: y + barH });
        rangeBox = { x, y, width: w, height: barH, fadeX: e.thin, fadeY: false, edges };
      }
      const runs: RunDot[] = e.per_run.flatMap((v, k) =>
        v === null
          ? []
          : [{ n: k + 1, cx: toX(v), cy, tx: toX(v), ty: cy, r: STRIP_RUN_RADIUS, tip: `${e.s.name}, run ${k + 1}: progressive ${formatScore(v)}` }],
      );
      e.s.strip = { cx, cy, box: rangeBox, runs, label };
    }
    let rowY = STRIP_ROWS_Y + rows.length * ROW_PITCH + (rows.length > 0 && missing.length > 0 ? 6 : 0);
    for (const row of missing) {
      const s = marks.find((m) => m.id === row.id);
      if (!s) continue;
      row.text = `${shorten(s.name, 22)}: not enough evidence`;
      row.glyph = { cx: PAD + 8, cy: rowY + LABEL_H / 2 };
      row.x = PAD + 22;
      row.y = rowY + 14;
      rowY += ROW_PITCH;
    }
    height = Math.max(STRIP_Y + STRIP_H + 14, rowY + 4);
    strip = {
      rect: { x: PAD, y: STRIP_Y, w: SIZE, h: STRIP_H },
      zeroX: toX(0),
      ends: [
        { text: "Conservative", x: PAD, y: STRIP_Y - 8, anchor: "start" },
        { text: "Progressive", x: PAD + SIZE, y: STRIP_Y - 8, anchor: "end" },
      ],
      missing,
    };
  }

  const notes = [
    ...marks.filter((s) => s.noEvidence).map((s) => `${s.name}: not enough evidence on either axis`),
    ...marks.filter((s) => s.thin !== null).map((s) => `${s.name}: ${(s.thin as string).replace(/^Thin/, "thin")}`),
  ];
  const legend: LegendItem[] = inputs.map((i) => ({
    id: i.id,
    slot: i.slot,
    name: i.name,
    shape: shapeFor(i.slot),
    visible: i.visible,
    hasData: i.test !== undefined,
    note: i.test === undefined ? "not in this test" : marks.find((s) => s.id === i.id)?.noEvidence ? "not enough evidence on either axis" : null,
  }));

  let empty: string | null = null;
  if (drawn.length === 0) {
    empty = inputs.length === 0 ? "Add a result to start a comparison." : withData.length === 0 ? "None of these sets has this test." : "Every set is hidden. Press a set in the legend to show it.";
  }

  const testName = withData[0]?.test.name ?? testKey;
  const sets = `${drawn.length} set${drawn.length === 1 ? "" : "s"}`;
  const body = drawn.map((i) => `${i.name}: ${summarize((i as SeriesInput & { test: TestResult }).test)}`).join(". ");
  const frame: PlotFrame = { ...baseFrame, height, viewBox: `0 0 ${baseFrame.width} ${height}` };
  return {
    frame,
    viewBox: frame.viewBox,
    width: frame.width,
    height,
    series: marks,
    strip,
    legend,
    legendText: BASE_TEXT + SELECT_TEXT + NO_EVIDENCE_TEXT + (hasStrip ? STRIP_TEXT : ""),
    notes,
    ariaLabel: `${testName}, comparison of ${sets}.${body === "" ? "" : ` ${body}.`}`,
    empty,
  };
}

// ------------------------------------------------------------------ drawing

/** A marker element. Class names carry every colour. */
export function markerEl(shape: Shape, cx: number, cy: number, r: number): SVGElement {
  const cls = "cmp-mark";
  const g = markerGeometry(shape, cx, cy, r);
  return g.kind === "circle" ? svg("circle", { class: cls, cx: g.cx, cy: g.cy, r: g.r }) : svg("polygon", { class: cls, points: g.points });
}

function labelEl(l: PlacedLabel): SVGElement {
  const attrs: Record<string, string | number> = { class: "cmp-label", x: l.x, y: l.y, "text-anchor": l.anchor };
  if (l.rotate !== 0) attrs["transform"] = `rotate(${l.rotate} ${l.x} ${l.y})`;
  return svg("text", attrs, l.text);
}

const group = (slot: number, id?: number, dim = false): SVGElement => {
  const attrs: Record<string, string | number> = { class: `cmp-series cmp-s${slot + 1}${dim ? " is-dim" : ""}` };
  if (id !== undefined) attrs["data-set"] = id;
  return svg("g", attrs);
};

export interface RenderOptions {
  /** On screen (the default) the markers are buttons. In an exported file they are plain shapes. */
  interactive?: boolean;
  /** The set whose range box, run dots and tags are drawn. Every other set shows only its mean and label. */
  openId?: number | null;
}

let compareCount = 0;

/** How much of a faded set shows. Enough to find it and press it, little enough that the open set stands out. */
const DIM_OPACITY = 0.35;

/** What an open set draws. Pressing any of it keeps the set open; the rest of the plot closes it. */
const DETAIL = ".cloud-run, .cloud-box, .cloud-spoke, .cloud-tag";

/** The accessible name of a set's mean marker. */
export const markName = (s: SeriesMarks, open: boolean): string =>
  `${s.name}: ${s.summary}.${s.thin === null ? "" : ` ${s.thin}`} Press to ${open ? "hide" : "show"} its runs.`;

/** A mean marker that can be pressed: a large hit area, a ring for keyboard focus, then the shape. */
function pressable(s: SeriesMarks, cx: number, cy: number, r: number, stop: boolean, open: boolean): SVGElement {
  const attrs: Record<string, string | number> = { class: "cmp-mark-g", "data-mean": "" };
  if (stop) {
    attrs["role"] = "button";
    attrs["tabindex"] = 0;
    attrs["aria-pressed"] = open ? "true" : "false";
    attrs["aria-label"] = markName(s, open);
  } else {
    attrs["aria-hidden"] = "true";
  }
  // The wide hit circle is only for finding a small marker. Open, it would sit over the run dots next to the mean.
  const hit = open ? [] : [svg("circle", { class: "cmp-mark-hit", cx, cy, r: 18 })];
  return svg(
    "g",
    attrs,
    ...hit,
    svg("circle", { class: "cmp-ring", cx, cy, r: r + 5 }),
    markerEl(s.shape, cx, cy, r),
  );
}

/** Draw the model. The result is an image; the legend and tables next to it are the text version. */
export function renderCompare(model: CompareModel, options: RenderOptions = {}): SVGElement {
  const interactive = options.interactive ?? true;
  const openId = options.openId ?? null;
  const uid = `cmpx${++compareCount}`;
  const root = svg("svg", {
    class: model.strip ? "plot cmp-plot cmp-has-strip" : "plot cmp-plot",
    viewBox: model.viewBox,
    role: interactive ? "group" : "img",
    "aria-label": model.ariaLabel,
    focusable: "false",
  });
  drawFrame(root, model.frame);
  for (const l of model.frame.labels) root.append(textEl(l, "plot-label"));
  if (model.strip) {
    const st = model.strip;
    root.append(svg("rect", { class: "cmp-strip", x: st.rect.x, y: st.rect.y, width: st.rect.w, height: st.rect.h }));
    root.append(bar({ x1: st.zeroX, y1: st.rect.y, x2: st.zeroX, y2: st.rect.y + st.rect.h }, "plot-axis"));
    for (const e of st.ends) root.append(svg("text", { class: "plot-label", x: e.x, y: e.y, "text-anchor": e.anchor }, e.text));
  }
  const defs = svg("defs");
  root.append(defs);
  const isOpen = (s: SeriesMarks): boolean => s.id === openId;
  // While a set is open every other set fades, so the open one stands out. They stay pressable.
  const faded = (id: number): boolean => openId !== null && id !== openId;
  const at = (s: SeriesMarks): SVGElement => group(s.slot, s.id, faded(s.id));
  // Names are not focusable, so the open set's name can go last. Markers stay in model order for the keyboard; a copy of the open marker is drawn on top instead.
  const openLast = [...model.series].sort((a, b) => Number(isOpen(a)) - Number(isOpen(b)));
  // Under layer: bands and the open set's range boxes. Then its spokes and run dots, then markers and tags, then leaders and labels, so a marker never hides a name.
  for (const s of model.series) {
    const g = at(s);
    for (const b of s.bands) {
      g.append(svg("rect", { class: "cmp-band", x: b.rect.x, y: b.rect.y, width: b.rect.w, height: b.rect.h }), bar(b.line, "cmp-bar-halo"), bar(b.line, "cmp-bar"));
    }
    if (isOpen(s) && s.cloud?.box) {
      const made = boxEls(s.cloud.box, `${uid}-${s.id}c`);
      defs.append(...made.defs);
      g.append(made.box);
    }
    if (isOpen(s) && s.strip?.box) {
      const made = boxEls(s.strip.box, `${uid}-${s.id}s`);
      defs.append(...made.defs);
      g.append(made.box);
    }
    root.append(g);
  }
  for (const s of model.series) {
    if (!isOpen(s)) continue;
    const g = at(s);
    if (s.cloud) g.append(...spokeEls(s.cloud.spokes));
    root.append(g);
  }
  for (const s of model.series) {
    if (!isOpen(s)) continue;
    const g = at(s);
    if (s.cloud) g.append(...runEls(s.cloud.runs, true));
    if (s.strip) g.append(...runEls(s.strip.runs, false));
    root.append(g);
  }
  for (const s of model.series) {
    const g = at(s);
    if (isOpen(s) && s.cloud) g.append(...tagEls(s.cloud.tags));
    const open = isOpen(s);
    if (interactive) {
      if (s.point) g.append(pressable(s, s.point.cx, s.point.cy, R, true, open));
      if (s.strip) g.append(pressable(s, s.strip.cx, s.strip.cy, R - 1, !s.point, open));
    } else {
      if (s.point) g.append(markerEl(s.shape, s.point.cx, s.point.cy, R));
      if (s.strip) g.append(markerEl(s.shape, s.strip.cx, s.strip.cy, R - 1));
    }
    root.append(g);
  }
  for (const s of openLast) {
    const g = at(s);
    for (const l of [s.label, s.strip?.label, ...s.bands.map((b) => b.label)]) {
      if (!l) continue;
      if (l.leader) g.append(bar(l.leader, "cmp-leader"));
      g.append(labelEl(l));
    }
    root.append(g);
  }
  // The open set's mean on top of every faded name and marker. It is a picture only: presses go to the real marker below.
  const open = model.series.find((s) => isOpen(s));
  if (open) {
    const g = svg("g", { class: `cmp-series cmp-s${open.slot + 1} cmp-top`, "data-set": open.id, "aria-hidden": "true" });
    if (open.point) g.append(markerEl(open.shape, open.point.cx, open.point.cy, R));
    if (open.strip) g.append(markerEl(open.shape, open.strip.cx, open.strip.cy, R - 1));
    root.append(g);
  }
  if (model.strip) {
    for (const row of model.strip.missing) {
      const g = group(row.slot, row.id, faded(row.id));
      g.append(markerEl(row.shape, row.glyph.cx, row.glyph.cy, R - 2));
      g.append(svg("text", { class: "cmp-label", x: row.x, y: row.y, "text-anchor": "start" }, row.text));
      root.append(g);
    }
  }
  return root;
}

/**
 * The comparison plot on the page: the drawing and the hint under it. Only one set is open at a time. Pressing a
 * marker (or its name) opens that set and closes any other; pressing it again, pressing Escape, or pressing empty
 * plot space closes it. `onChange` is told the open set so the page can keep it across redraws.
 */
export function mountCompare(model: CompareModel, initial: number | null, onChange: (id: number | null) => void): HTMLElement {
  let openId = initial !== null && model.series.some((s) => s.id === initial) ? initial : null;
  if (openId !== initial) onChange(openId);
  let current = renderCompare(model, { openId });
  const holder = h("div", { class: "plot-holder" }, current, h("p", { class: "plot-hint" }, COMPARE_HINT));
  if (openId !== null) watchEscape(holder, true, () => set(null));
  const set = (next: number | null, focus = false): void => {
    if (next === openId) return;
    const hadFocus = focus || (typeof document !== "undefined" && current.contains(document.activeElement));
    const active = typeof document !== "undefined" ? (document.activeElement as Element | null) : null;
    const focusedSet = focus ? (next === null ? null : String(next)) : hadFocus ? (active?.closest?.("[data-set]")?.getAttribute("data-set") ?? null) : null;
    openId = next;
    watchEscape(holder, openId !== null, () => set(null));
    onChange(next);
    const fresh = renderCompare(model, { openId });
    current.replaceWith(fresh);
    current = fresh;
    if (hadFocus) {
      const target = focusedSet === null ? null : (fresh.querySelector(`[data-set="${focusedSet}"] [role="button"]`) as SVGElement | null);
      (target ?? (fresh.querySelector('[role="button"]') as SVGElement | null))?.focus();
    }
  };
  holder.addEventListener("click", (e) => {
    const t = e.target as Element | null;
    if (!t || !current.contains(t)) return;
    const hit = t.closest("[data-mean], .cmp-label");
    const id = hit?.closest("[data-set]")?.getAttribute("data-set");
    const has = id !== null && id !== undefined && model.series.some((s) => s.id === Number(id) && (s.point || s.strip));
    if (hit && has) set(openId === Number(id) ? null : Number(id), true);
    else if (!hit && !t.closest(DETAIL)) set(null);
  });
  holder.addEventListener("keydown", (e) => {
    const k = e as KeyboardEvent;
    const t = k.target as Element | null;
    if ((k.key === "Enter" || k.key === " ") && t?.closest?.("[data-mean]")) {
      k.preventDefault();
      const id = Number(t.closest("[data-set]")?.getAttribute("data-set"));
      set(openId === id ? null : id);
    } else if (k.key === "Escape" && openId !== null) {
      set(null);
    }
  });
  return holder;
}

// -------------------------------------------------------------------- export

const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const INK = "#101216";
const WHITE = palette.background;
const hue = palette.source;

/** Literal light-theme rules for every class the exported SVG uses, so the file needs no page CSS. */
export function exportCss(): string {
  const a = palette.alpha;
  const rules = [
    `.plot-bg{fill:${WHITE};stroke:none}`,
    `.plot-quad{stroke:none;fill-opacity:${a}}`,
    `.plot-red{fill:${hue.red}}`,
    `.plot-blue{fill:${hue.blue}}`,
    `.plot-green{fill:${hue.green}}`,
    `.plot-yellow{fill:${hue.yellow}}`,
    `.plot-frame{fill:none;stroke:${INK};stroke-opacity:0.55;stroke-width:1}`,
    `.plot-grid{stroke:${INK};stroke-opacity:0.18;stroke-width:1}`,
    `.plot-axis{stroke:${INK};stroke-opacity:0.7;stroke-width:1.5}`,
    `.plot-tick{fill:${INK};fill-opacity:0.75;font:500 12.5px ${FONT_STACK}}`,
    `.plot-label{fill:${INK};font:600 ${FONT}px ${FONT_STACK}}`,
    `.cmp-strip{fill:${INK};fill-opacity:0.07;stroke:${INK};stroke-opacity:0.55;stroke-width:1}`,
    `.cmp-band{fill-opacity:0.14}`,
    `.cmp-bar-halo{stroke:${WHITE};stroke-width:5;stroke-linecap:butt}`,
    `.cmp-bar{stroke-width:2.5;stroke-linecap:butt}`,
    `.cmp-mark{stroke:${INK};stroke-width:1.6}`,
    `.cloud-fill{fill-opacity:0.16}`,
    `.cloud-edge{stroke-width:2;stroke-linecap:butt}`,
    `.cloud-spoke{stroke-width:1.2;stroke-opacity:0.55}`,
    `.cloud-dot{stroke:${WHITE};stroke-width:1.5}`,
    `.cloud-num{fill:${WHITE};font:700 12px ${FONT_STACK};text-anchor:middle;dominant-baseline:central}`,
    `.cloud-hit{fill:none}`,
    `.cloud-box,.cloud-run,.cloud-rs{pointer-events:none}`,
    `.cloud-tag{fill:${INK};font:600 13.5px ${FONT_STACK};paint-order:stroke;stroke:${WHITE};stroke-width:3;stroke-linejoin:round}`,
    `.cmp-series.is-dim{opacity:${DIM_OPACITY}}`,
    `.cmp-top{pointer-events:none}`,
    `.cmp-leader{stroke:${INK};stroke-opacity:0.6;stroke-width:1}`,
    `.cmp-label{fill:${INK};font:600 ${FONT}px ${FONT_STACK};paint-order:stroke;stroke:${WHITE};stroke-width:4;stroke-linejoin:round}`,
    `.cmp-export-bg{fill:${WHITE}}`,
    `.cmp-export-title{fill:${INK};font:700 14px ${FONT_STACK}}`,
    `.cmp-export-name{fill:${INK};font:600 14px ${FONT_STACK}}`,
    `.cmp-export-note{fill:#4d535c;font:400 12px ${FONT_STACK}}`,
  ];
  series.light.forEach((c, i) => {
    const n = i + 1;
    rules.push(
      `.cmp-s${n} .cmp-bar{stroke:${c}}`,
      `.cmp-s${n} .cmp-band{fill:${c}}`,
      `.cmp-s${n} .cmp-mark{fill:${c}}`,
      `.cmp-s${n} .cloud-fill{fill:${c}}`,
      `.cmp-s${n} .cloud-edge,.cmp-s${n} .cloud-spoke{stroke:${c}}`,
      `.cmp-s${n} .cloud-dot{fill:${c}}`,
    );
  });
  return rules.join("\n");
}

/** Code points XML 1.0 forbids: C0 controls except tab, LF and CR, lone surrogates, U+FFFE and U+FFFF. */
const XML_ILLEGAL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu;

/** Drop what XML cannot hold, then escape. Text and attribute values both pass through here, so no file-controlled string can make the export malformed. */
const escapeXml = (s: string): string =>
  s.replace(XML_ILLEGAL, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Serialise by hand: outerHTML is HTML, and some engines leave "<" and "&" raw inside attribute values. */
function toXml(node: Node): string {
  if (node.nodeType === 3) return escapeXml(node.textContent ?? "");
  if (node.nodeType !== 1) return "";
  const el = node as Element;
  const name = el.localName || el.tagName;
  const attrs = Array.from(el.attributes)
    .map((a) => ` ${a.name}="${escapeXml(a.value)}"`)
    .join("");
  const kids = Array.from(el.childNodes).map(toXml).join("");
  return kids === "" ? `<${name}${attrs}/>` : `<${name}${attrs}>${kids}</${name}>`;
}

function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line !== "" && line.length + 1 + word.length > max) {
      lines.push(line);
      line = word;
    } else {
      line = line === "" ? word : `${line} ${word}`;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

/** One standalone SVG: the plot as it is shown (the open set with its runs and range, if there is one), with the legend baked in under it, on a light background. */
export function exportCompareSvg(model: CompareModel, testName: string, openId: number | null = null): string {
  const shown = model.legend.filter((l) => l.visible);
  const open = openId === null ? undefined : model.series.find((s) => s.id === openId);
  const legendText =
    BASE_TEXT +
    (open ? ` ${open.name} is open: ${OPEN_TEXT.trim()}` : "") +
    NO_EVIDENCE_TEXT +
    (model.strip ? STRIP_TEXT : "");
  const note = wrap(legendText, 62);
  const top = model.height + 18;
  const rows = shown.length;
  const legendH = 22 + rows * 22 + 8 + note.length * 16 + 12;
  const total = model.height + legendH + 6;
  const root = renderCompare(model, { interactive: false, openId: open ? open.id : null });
  root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  root.setAttribute("viewBox", `0 0 ${model.width} ${total}`);
  root.setAttribute("width", String(model.width * 2));
  root.setAttribute("height", String(total * 2));
  root.removeAttribute("class");
  root.removeAttribute("focusable");
  root.setAttribute("aria-label", model.ariaLabel);
  root.insertBefore(svg("rect", { class: "cmp-export-bg", x: 0, y: 0, width: model.width, height: total }), root.firstChild);
  root.insertBefore(svg("desc", {}, `${model.ariaLabel} ${legendText}`), root.firstChild);
  root.insertBefore(svg("title", {}, `fourfold comparison: ${testName}`), root.firstChild);
  root.insertBefore(svg("style", {}, exportCss()), root.firstChild);

  root.append(svg("text", { class: "cmp-export-title", x: PAD, y: top + 4 }, "Sets"));
  shown.forEach((l, i) => {
    const y = top + 24 + i * 22;
    const g = group(l.slot, undefined, open !== undefined && l.hasData && l.id !== open.id);
    g.append(markerEl(l.shape, PAD + 8, y - 5, 6));
    g.append(svg("text", { class: "cmp-export-name", x: PAD + 24, y }, l.name));
    if (l.note) g.append(svg("text", { class: "cmp-export-note", x: PAD + 24 + codePoints(l.name).length * 7.6 + 8, y }, l.note));
    root.append(g);
  });
  const notesTop = top + 24 + rows * 22 + 6;
  note.forEach((line, i) => root.append(svg("text", { class: "cmp-export-note", x: PAD, y: notesTop + i * 16 }, line)));
  return `<?xml version="1.0" encoding="UTF-8"?>\n${toXml(root)}\n`;
}

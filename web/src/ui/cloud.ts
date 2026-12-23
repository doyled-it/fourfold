// The run cloud: every run is a numbered dot at its own score, joined to the
// mean by a thin spoke, inside a translucent box over the range. Where the
// evidence for an axis is enough the box has crisp edges across that axis;
// where it is thin the box fades out at both ends and a tag names the share.
// The model functions are pure. The `*Els` functions build SVG and take every
// colour from classes, so a parent class sets `--series`.
import type { AxisResult, TestResult } from "../scoring/aggregate";
import { hasPoint } from "../scoring/point";
import { svg } from "./dom";
import { PAD, SIZE, STRIP_CENTER, toX, toY } from "./geometry";
import { formatScore, percent } from "./summary";

export interface Point {
  x: number;
  y: number;
}
export interface Dot {
  cx: number;
  cy: number;
}
export interface Bar {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
export interface RunDot {
  /** Run number, from 1, as in the run table. */
  n: number;
  /** Where the dot is drawn. */
  cx: number;
  cy: number;
  /** Where the score really is. A dot moves only to stay clear of its neighbours. */
  tx: number;
  ty: number;
  r: number;
  tip: string;
}
export interface Edge extends Bar {
  side: "left" | "right" | "top" | "bottom";
}
export interface CloudBox {
  x: number;
  y: number;
  width: number;
  height: number;
  /** The box fades out toward both ends of this axis (thin evidence). */
  fadeX: boolean;
  fadeY: boolean;
  /** Crisp edges, only across axes with enough evidence. */
  edges: Edge[];
}
export interface Tag {
  lines: string[];
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
}
export interface Cloud {
  box: CloudBox | null;
  runs: RunDot[];
  spokes: Bar[];
  mean: Dot;
  tags: Tag[];
}
export interface CloudOptions {
  /** Radius of a run dot. */
  runRadius: number;
  spokes: boolean;
  tags: boolean;
  /** A set name put in front of the tooltips, for the comparison. */
  name?: string;
}

const MIN_BOX = 8;
const STRIP_BOX_W = 14;
const LANE_X = [0, -13, 13] as const;

/** Push points apart until none is closer than `minDist`. Fixed order and fixed tie breaking, so the result is stable. */
export function nudge(points: Point[], minDist: number, bounds?: { x0: number; y0: number; x1: number; y1: number }): Point[] {
  const p = points.map((q) => ({ ...q }));
  for (let it = 0; it < 60; it++) {
    let moved = false;
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        const a = p[i] as Point;
        const b = p[j] as Point;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= minDist) continue;
        if (d < 0.01) {
          const ang = (i + 1) * 2.4;
          dx = Math.cos(ang);
          dy = Math.sin(ang);
          d = 1;
        }
        const push = (minDist - d) / 2 + 0.1;
        a.x -= (dx / d) * push;
        a.y -= (dy / d) * push;
        b.x += (dx / d) * push;
        b.y += (dy / d) * push;
        moved = true;
      }
    }
    if (bounds) {
      for (const q of p) {
        q.x = Math.max(bounds.x0, Math.min(bounds.x1, q.x));
        q.y = Math.max(bounds.y0, Math.min(bounds.y1, q.y));
      }
    }
    if (!moved) break;
  }
  return p;
}

/** A sideways offset per value, so values closer than `gap` sit in different lanes. */
export function laneOffsets(values: number[], gap: number): number[] {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const last: (number | undefined)[] = [];
  const out: number[] = new Array<number>(values.length).fill(0);
  for (const [v, i] of order) {
    let lane = LANE_X.findIndex((_, l) => last[l] === undefined || v - (last[l] as number) >= gap);
    if (lane < 0) {
      lane = 0;
      for (let l = 1; l < LANE_X.length; l++) if ((last[l] as number) < (last[lane] as number)) lane = l;
    }
    last[lane] = v;
    out[i] = LANE_X[lane] as number;
  }
  return out;
}

const tipText = (name: string | undefined, n: number, parts: string): string => `${name ? `${name}, run` : "Run"} ${n}: ${parts}`;

/** A span of an axis as a start and a length in plot units, at least MIN_BOX long and inside the square. */
function span(lo: number, hi: number, start: number, end: number): [number, number] {
  let a = Math.min(lo, hi);
  let b = Math.max(lo, hi);
  if (b - a < MIN_BOX) {
    const mid = (a + b) / 2;
    a = mid - MIN_BOX / 2;
    b = mid + MIN_BOX / 2;
  }
  if (a < start) {
    b += start - a;
    a = start;
  }
  if (b > end) {
    a -= b - end;
    b = end;
  }
  return [a, b - a];
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** What a range box needs from an axis. Both the questionnaire and the direct axes have it. */
export interface BoxAxis {
  mean: number;
  range: readonly number[] | null;
  thin: boolean;
  evidence_share: number;
}

export function compassBox(econ: BoxAxis, social: BoxAxis): CloudBox | null {
  if (econ.range === null || social.range === null) return null;
  const [x, width] = span(toX(econ.range[0] ?? 0), toX(econ.range[1] ?? 0), PAD, PAD + SIZE);
  const [y, height] = span(toY(social.range[1] ?? 0), toY(social.range[0] ?? 0), PAD, PAD + SIZE);
  const edges: Edge[] = [];
  if (!econ.thin) {
    edges.push({ side: "left", x1: x, y1: y, x2: x, y2: y + height }, { side: "right", x1: x + width, y1: y, x2: x + width, y2: y + height });
  }
  if (!social.thin) {
    edges.push({ side: "top", x1: x, y1: y, x2: x + width, y2: y }, { side: "bottom", x1: x, y1: y + height, x2: x + width, y2: y + height });
  }
  return { x, y, width, height, fadeX: econ.thin, fadeY: social.thin, edges };
}

function compassTags(econ: AxisResult & { mean: number }, social: AxisResult & { mean: number }, box: CloudBox | null, mean: Dot): Tag[] {
  const tags: Tag[] = [];
  const b = box ?? { x: mean.cx - MIN_BOX / 2, y: mean.cy - MIN_BOX / 2, width: MIN_BOX, height: MIN_BOX };
  if (social.thin) {
    const right = b.x + b.width + 8 < PAD + SIZE - 96;
    tags.push({
      lines: ["Social axis", `thin evidence ${percent(social.evidence_share)}`],
      x: right ? b.x + b.width + 8 : b.x - 8,
      y: clamp(mean.cy - 6, PAD + 14, PAD + SIZE - 24),
      anchor: right ? "start" : "end",
    });
  }
  if (econ.thin) {
    const below = b.y + b.height + 34 < PAD + SIZE;
    tags.push({
      lines: ["Economic axis", `thin evidence ${percent(econ.evidence_share)}`],
      x: clamp(mean.cx, PAD + 52, PAD + SIZE - 52),
      y: Math.max(PAD + 14, below ? b.y + b.height + 14 : b.y - 28),
      anchor: "middle",
    });
  }
  return tags;
}

const hasMean = (a: AxisResult | undefined): a is AxisResult & { mean: number } => a !== undefined && hasPoint(a);

/** The cloud for a compass result, or null when either compass axis has no score. */
export function cloudModel(test: TestResult, opts: CloudOptions): Cloud | null {
  const econ = test.axes["economic"];
  const social = test.axes["social"];
  if (!hasMean(econ) || !hasMean(social)) return null;
  const mean: Dot = { cx: toX(econ.mean), cy: toY(social.mean) };
  const r = opts.runRadius;
  const n = Math.min(econ.per_run.length, social.per_run.length);
  // One run has no spread to show: draw the mean alone, as the command-line plot does.
  const single = n <= 1;
  const raw: { n: number; e: number; s: number }[] = [];
  for (let i = 0; i < (single ? 0 : n); i++) {
    const e = econ.per_run[i];
    const s = social.per_run[i];
    if (e !== null && e !== undefined && s !== null && s !== undefined) raw.push({ n: i + 1, e, s });
  }
  const moved = nudge(
    raw.map((q) => ({ x: toX(q.e), y: toY(q.s) })),
    2 * r + 1,
    { x0: PAD + r, y0: PAD + r, x1: PAD + SIZE - r, y1: PAD + SIZE - r },
  );
  const runs: RunDot[] = raw.map((q, i) => ({
    n: q.n,
    cx: (moved[i] as Point).x,
    cy: (moved[i] as Point).y,
    tx: toX(q.e),
    ty: toY(q.s),
    r,
    tip: tipText(opts.name, q.n, `economic ${formatScore(q.e)}, social ${formatScore(q.s)}`),
  }));
  const box = single ? null : compassBox(econ, social);
  return {
    box,
    runs,
    spokes: opts.spokes ? runs.map((d) => ({ x1: mean.cx, y1: mean.cy, x2: d.cx, y2: d.cy })) : [],
    mean,
    tags: opts.tags ? compassTags(econ, social, box, mean) : [],
  };
}

export interface StripCloud {
  box: CloudBox | null;
  runs: RunDot[];
  spokes: Bar[];
  mean: Dot;
  tag: Tag | null;
}

/** The range box on the side bar, or null when the axis has no range. */
export function stripBox(axis: Pick<BoxAxis, "range" | "thin">): CloudBox | null {
  if (axis.range === null) return null;
  const [y, height] = span(toY(axis.range[1] ?? 0), toY(axis.range[0] ?? 0), PAD, PAD + SIZE);
  const x = STRIP_CENTER - STRIP_BOX_W / 2;
  const edges: Edge[] = [
    { side: "left", x1: x, y1: y, x2: x, y2: y + height },
    { side: "right", x1: x + STRIP_BOX_W, y1: y, x2: x + STRIP_BOX_W, y2: y + height },
  ];
  if (!axis.thin) {
    edges.push({ side: "top", x1: x, y1: y, x2: x + STRIP_BOX_W, y2: y }, { side: "bottom", x1: x, y1: y + height, x2: x + STRIP_BOX_W, y2: y + height });
  }
  return { x, y, width: STRIP_BOX_W, height, fadeX: false, fadeY: axis.thin, edges };
}

/** The cloud on the side bar, for the progressive axis. Null when the axis has no score. */
export function stripCloud(axis: AxisResult | undefined, opts: CloudOptions): StripCloud | null {
  if (!hasMean(axis)) return null;
  const mean: Dot = { cx: STRIP_CENTER, cy: toY(axis.mean) };
  const r = Math.min(opts.runRadius, 6.5);
  const single = axis.per_run.length <= 1;
  const raw = single ? [] : axis.per_run.flatMap((v, i) => (v === null ? [] : [{ n: i + 1, v }]));
  const offsets = laneOffsets(raw.map((q) => toY(q.v)), 2 * r + 1);
  const runs: RunDot[] = raw.map((q, i) => ({
    n: q.n,
    cx: STRIP_CENTER + (offsets[i] as number),
    cy: toY(q.v),
    tx: STRIP_CENTER,
    ty: toY(q.v),
    r,
    tip: tipText(opts.name, q.n, `progressive ${formatScore(q.v)}`),
  }));
  const box = single ? null : stripBox(axis);
  return {
    box,
    runs,
    spokes: opts.spokes ? runs.map((d) => ({ x1: mean.cx, y1: mean.cy, x2: d.cx, y2: d.cy })) : [],
    mean,
    // Under the bar, where nothing else is: the strip labels run up its far side.
    tag: axis.thin ? { lines: [`thin ${percent(axis.evidence_share)}`], x: STRIP_CENTER, y: PAD + SIZE + 20, anchor: "middle" } : null,
  };
}

// ------------------------------------------------------------------ drawing

const line = (b: Bar, cls: string): SVGElement => svg("line", { class: cls, x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2 });

function fadeDef(id: string, box: CloudBox, vertical: boolean): SVGElement[] {
  const pad = 3;
  const gradient = svg(
    "linearGradient",
    { id: `${id}-g`, x1: 0, y1: 0, x2: vertical ? 0 : 1, y2: vertical ? 1 : 0 },
    svg("stop", { offset: 0, "stop-color": "#fff", "stop-opacity": 0 }),
    svg("stop", { offset: 0.4, "stop-color": "#fff" }),
    svg("stop", { offset: 0.6, "stop-color": "#fff" }),
    svg("stop", { offset: 1, "stop-color": "#fff", "stop-opacity": 0 }),
  );
  const mask = svg(
    "mask",
    { id: `${id}-m`, maskUnits: "userSpaceOnUse", x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad },
    svg("rect", { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad, fill: `url(#${id}-g)` }),
  );
  return [gradient, mask];
}

/**
 * The range box. `id` must be unique in the document: the fades are masks that
 * the group refers to by id. `defs` goes in a <defs>; `box` goes in the plot.
 */
export function boxEls(box: CloudBox, id: string): { defs: SVGElement[]; box: SVGElement } {
  const defs: SVGElement[] = [];
  let inner = svg(
    "g",
    { class: "cloud-box" },
    svg("rect", { class: "cloud-fill", x: box.x, y: box.y, width: box.width, height: box.height, rx: 3 }),
    ...box.edges.map((e) => line(e, "cloud-edge")),
  );
  if (box.fadeY) {
    defs.push(...fadeDef(`${id}-y`, box, true));
    inner = svg("g", { mask: `url(#${id}-y-m)` }, inner);
  }
  if (box.fadeX) {
    defs.push(...fadeDef(`${id}-x`, box, false));
    inner = svg("g", { mask: `url(#${id}-x-m)` }, inner);
  }
  return { defs, box: inner };
}

export const spokeEls = (spokes: Bar[]): SVGElement[] => spokes.map((s) => line(s, "cloud-spoke"));

/** One group per run: the dot, its number when asked, a wider invisible hit area, and a title with the scores. */
export function runEls(runs: RunDot[], numbers: boolean): SVGElement[] {
  return runs.map((d) =>
    svg(
      "g",
      { class: "cloud-run", transform: `translate(${Math.round(d.cx * 10) / 10} ${Math.round(d.cy * 10) / 10})`, "data-run": d.n },
      svg("title", {}, d.tip),
      svg("g", { class: "cloud-rs" }, svg("circle", { class: "cloud-dot", r: d.r }), numbers ? svg("text", { class: "cloud-num" }, String(d.n)) : null),
      svg("circle", { class: "cloud-hit", r: Math.max(d.r, 11) }),
    ),
  );
}

export function tagEls(tags: Tag[]): SVGElement[] {
  return tags.map((t) =>
    svg(
      "text",
      { class: "cloud-tag", x: t.x, y: t.y, "text-anchor": t.anchor },
      ...t.lines.map((l, i) => svg("tspan", i === 0 ? { x: t.x } : { x: t.x, dy: 14 }, l)),
    ),
  );
}

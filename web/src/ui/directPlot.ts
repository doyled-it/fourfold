// The direct placement half of the single plot, as pure geometry. The questionnaire's
// own cloud is built in plot.ts and cloud.ts; this adds a marker, a range box and a
// connector for direct placement. Direct has one value per axis, so no run dots.
import type { DirectAxis, DirectTestResult } from "../scoring/direct";
import { hasPoint } from "../scoring/point";
import { noPointText } from "./missing";
import { compassBox, stripBox, type Bar, type CloudBox, type Dot, type Tag } from "./cloud";
import { PAD, SIZE, STRIP_CENTER, toX, toY } from "./geometry";
import { capitalise, summarize } from "./summary";

export interface DirectMark {
  mean: Dot;
  box: CloudBox | null;
  tags: Tag[];
}
export interface MethodLabel {
  text: string;
  x: number;
  y: number;
  anchor: "middle";
  method: "questionnaire" | "direct";
}
export interface DirectPlotModel {
  compass: DirectMark | null;
  strip: DirectMark | null;
  /** From the questionnaire marker to the direct marker, on the compass square. */
  connector: Bar | null;
  /** The same on the side bar. */
  stripConnector: Bar | null;
  /** Names the two markers when both are on the square. */
  labels: MethodLabel[];
  /** Accessible name of the direct marker, before the press instruction. */
  name: string;
  summary: string;
  thin: string | null;
  /** Axes the questionnaire has but direct placement has no score on. */
  notes: string[];
}

const scored = (a: DirectAxis | undefined): a is DirectAxis & { mean: number } => a !== undefined && hasPoint(a);
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** "no direct placement point (...)" when the direct compass marker is missing, else null. */
export const directMissing = (test: DirectTestResult): string | null => noPointText("direct placement", test.axes);

export const passages = (a: DirectAxis): string => `${a.n_scored} of ${a.n_passages} passages`;

/** "Thin evidence on the social axis (12 of 385 passages)." or null. */
export function directThinSentence(test: DirectTestResult): string | null {
  const thin = Object.entries(test.axes).filter(([, a]) => a.thin && hasPoint(a));
  if (thin.length === 0) return null;
  const names = thin.map(([n]) => n).join(" and ");
  const counts = thin.map(([, a]) => passages(a)).join(" and ");
  return `Thin evidence on the ${names} ${thin.length === 1 ? "axis" : "axes"} (${counts}).`;
}

/** On the far side of the marker from the questionnaire marker, past the method label, so it never covers the pair. */
function compassTag(econ: DirectAxis, social: DirectAxis, box: CloudBox | null, mean: Dot, other: Dot | null): Tag {
  const b = box ?? { x: mean.cx, y: mean.cy, width: 0, height: 0 };
  const up = other === null ? true : mean.cy <= other.cy;
  const y = up ? Math.max(PAD + 14, b.y - 46) : Math.min(PAD + SIZE - 20, b.y + b.height + 36);
  return {
    lines: [`Economic: ${passages(econ)}`, `Social: ${passages(social)}`],
    x: clamp(mean.cx, PAD + 110, PAD + SIZE - 110),
    y,
    anchor: "middle",
  };
}

/**
 * `qCompass` and `qStrip` are where the questionnaire marker sits, or null when it has none.
 * `hasStrip` is whether the plot has a side bar at all.
 */
export function directPlotModel(
  test: DirectTestResult,
  testName: string,
  qAxes: readonly string[],
  qCompass: Dot | null,
  qStrip: Dot | null,
  hasStrip: boolean,
): DirectPlotModel {
  const econ = test.axes["economic"];
  const social = test.axes["social"];
  const prog = test.axes["progressive"];

  let compass: DirectMark | null = null;
  if (scored(econ) && scored(social)) {
    const mean: Dot = { cx: toX(econ.mean), cy: toY(social.mean) };
    const box = compassBox(econ, social);
    compass = { mean, box, tags: [compassTag(econ, social, box, mean, qCompass)] };
  }
  let strip: DirectMark | null = null;
  if (hasStrip && scored(prog)) {
    const mean: Dot = { cx: STRIP_CENTER, cy: toY(prog.mean) };
    strip = { mean, box: stripBox(prog), tags: [{ lines: [`${prog.n_scored} of ${prog.n_passages}`], x: STRIP_CENTER, y: PAD + SIZE + 20, anchor: "middle" }] };
  }

  const connector = compass && qCompass ? { x1: qCompass.cx, y1: qCompass.cy, x2: compass.mean.cx, y2: compass.mean.cy } : null;
  const stripConnector = strip && qStrip ? { x1: qStrip.cx, y1: qStrip.cy, x2: strip.mean.cx, y2: strip.mean.cy } : null;

  const labels: MethodLabel[] = [];
  if (compass && qCompass) {
    // Each label sits on the far side of its marker from the other, so the pair never covers a label.
    const directUp = compass.mean.cy <= qCompass.cy;
    const x = (m: Dot): number => clamp(m.cx, PAD + 50, PAD + SIZE - 50);
    labels.push(
      { text: "Direct placement", x: x(compass.mean), y: directUp ? compass.mean.cy - 16 : compass.mean.cy + 26, anchor: "middle", method: "direct" },
      { text: "Questionnaire", x: x(qCompass), y: directUp ? qCompass.cy + 26 : qCompass.cy - 16, anchor: "middle", method: "questionnaire" },
    );
  }

  const names = new Set([...qAxes, ...Object.keys(test.axes)]);
  const notes: string[] = [];
  for (const axis of names) {
    const a = test.axes[axis];
    if (scored(a)) continue;
    if (a !== undefined && a.mean !== null) {
      notes.push(`Direct placement has no point on the ${axis} axis (below the evidence floor), so it has no marker.`);
    } else {
      notes.push(`Direct placement has no score on the ${axis} axis, so it has no marker.`);
    }
  }

  const summary = summarize(test);
  const thin = directThinSentence(test);
  return {
    compass,
    strip,
    connector,
    stripConnector,
    labels,
    name: `${testName}, direct placement: ${summary}.${thin === null ? "" : ` ${thin}`} Marker has a cut-out centre.`,
    summary: capitalise(summary),
    thin,
    notes,
  };
}

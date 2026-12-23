// Words for what a method lacks on the compass. An axis can be missing a point
// because the text gave no evidence at all, or because the evidence was below the
// floor (the numbers stay in the tables, only the point goes). The plot notes name
// which, so a note never says the whole plot has no evidence when one method
// still has a point.
import { hasPoint } from "../scoring/point";

const COMPASS_AXES = ["economic", "social"] as const;

interface AxisState {
  mean: number | null;
  not_enough_evidence: boolean;
}

const list = (names: string[]): string => names.join(" and ");
const noun = (names: string[]): string => (names.length === 1 ? "axis" : "axes");

/** "economic axis below the evidence floor", or null when both compass axes have a point (or are absent). */
export function missingAxes(axes: Record<string, AxisState | undefined>): string | null {
  const floor: string[] = [];
  const none: string[] = [];
  for (const name of COMPASS_AXES) {
    const a = axes[name];
    if (a === undefined || hasPoint(a)) continue;
    (a.mean === null ? none : floor).push(name);
  }
  const parts: string[] = [];
  if (floor.length > 0) parts.push(`${list(floor)} ${noun(floor)} below the evidence floor`);
  if (none.length > 0) parts.push(`no evidence on the ${list(none)} ${noun(none)}`);
  return parts.length === 0 ? null : parts.join(", ");
}

/** "no questionnaire point (economic axis below the evidence floor)", or null when it has a compass point. */
export function noPointText(method: string, axes: Record<string, AxisState | undefined>): string | null {
  const why = missingAxes(axes);
  return why === null ? null : `no ${method} point (${why})`;
}

// A number from an axis that is below the evidence floor. The tables keep the
// number but show it in grey with a label, so the reader sees it is not a score.
import { data } from "../scoring/data";
import { h } from "./dom";
import type { Child } from "./dom";

/** The short label in a table cell. The full phrase is its title, and the footnote explains it. */
export const FLOOR_LABEL = "below floor";
export const FLOOR_LABEL_FULL = "below the evidence floor";

/** True when the axis has numbers but no point: its mean is kept and it is hidden. */
export const belowFloor = (axis: { mean: number | null; not_enough_evidence: boolean }): boolean =>
  axis.mean !== null && axis.not_enough_evidence;

/** The class list for a table cell: `below-floor` adds the grey. */
export const cellClass = (base: string, below: boolean): string => (below ? `${base} below-floor`.trim() : base);

/** The label under a grey number. */
export const floorLabel = (): HTMLElement => h("span", { class: "floor-label", title: FLOOR_LABEL_FULL }, FLOOR_LABEL);

/** `text`, followed by the floor label when the cell is below the floor. */
export function floorContent(text: string, below: boolean): Child[] {
  return below ? [text, " ", floorLabel()] : [text];
}

/** True when any of these axes keeps numbers but has no point. */
export const anyBelowFloor = (axes: Iterable<{ mean: number | null; not_enough_evidence: boolean }>): boolean => {
  for (const a of axes) if (belowFloor(a)) return true;
  return false;
};

/** The footnote that explains "below floor". Shown once under the tables that use it. */
export function floorNote(): HTMLElement {
  const share = Math.round(data.confidence.min_evidence_floor * 100);
  const passages = data.direct.min_scored_floor;
  return h(
    "p",
    { class: "floor-note" },
    `Below floor: this axis has less evidence than the minimum (${share}% of the propositions for the questionnaire, ${passages} passages for direct placement), so it has no point on the plot. Its numbers are kept for reference.`,
  );
}

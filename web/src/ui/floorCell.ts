// A number from an axis that is below the evidence floor. The tables keep the
// number but show it in grey with a label, so the reader sees it is not a score.
import { h } from "./dom";
import type { Child } from "./dom";

export const FLOOR_LABEL = "below the evidence floor";

/** True when the axis has numbers but no point: its mean is kept and it is hidden. */
export const belowFloor = (axis: { mean: number | null; not_enough_evidence: boolean }): boolean =>
  axis.mean !== null && axis.not_enough_evidence;

/** The class list for a table cell: `below-floor` adds the grey. */
export const cellClass = (base: string, below: boolean): string => (below ? `${base} below-floor`.trim() : base);

/** The label under a grey number. */
export const floorLabel = (): HTMLElement => h("span", { class: "floor-label" }, FLOOR_LABEL);

/** `text`, followed by the floor label when the cell is below the floor. */
export function floorContent(text: string, below: boolean): Child[] {
  return below ? [text, " ", floorLabel()] : [text];
}

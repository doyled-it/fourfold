// Whether an axis result has a point to draw. The twin of fourfold/scoring/point.py.

/**
 * True when the axis has a score and is not below its evidence floor. A hidden
 * axis keeps its numbers (the tables show them in grey) but is never drawn as a
 * point and never agrees or disagrees with the other method.
 */
export function hasPoint(axis: { mean: number | null; not_enough_evidence: boolean }): boolean {
  return axis.mean !== null && !axis.not_enough_evidence;
}

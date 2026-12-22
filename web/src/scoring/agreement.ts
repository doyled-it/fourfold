// How far the questionnaire and direct placement agree. The twin of
// fourfold/scoring/agreement.py, pinned by fourfold/data/golden-direct.json.
// Agreement is not accuracy: both methods use the same model.

export type AgreementState = "agree" | "mixed" | "disagree";

export const SAME_MODEL_NOTE =
  "Both methods used the same model, so agreement does not show the placement is correct.";

const side = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0);

export function axisAgreement(
  a: number | null,
  aRange: readonly number[] | null,
  b: number | null,
  bRange: readonly number[] | null,
  minGap: number,
): AgreementState {
  if (a === null || b === null || aRange === null || bRange === null) return "mixed";
  const sa = side(a);
  const sb = side(b);
  if (sa === 0 || sb === 0) return "mixed";
  const [aLow = 0, aHigh = 0] = aRange;
  const [bLow = 0, bHigh = 0] = bRange;
  const overlap = aLow <= bHigh && bLow <= aHigh;
  if (sa === sb) return overlap ? "agree" : "mixed";
  return !overlap || Math.abs(a - b) >= minGap ? "disagree" : "mixed";
}

/** Economic below zero is left, social above zero is authoritarian. */
export function quadrantName(economic: number | null, social: number | null): string | null {
  if (!economic || !social) return null;
  return `${social > 0 ? "authoritarian" : "libertarian"} ${economic > 0 ? "right" : "left"}`;
}

export function quadrantSentence(questionnaire: string | null, direct: string | null): string {
  if (questionnaire === null || direct === null) {
    return "The quadrants cannot be compared: a method has no score, or a score of exactly zero, on an axis.";
  }
  if (questionnaire === direct) return `Both methods place this text in the ${questionnaire} quadrant.`;
  return `The methods place this text in different quadrants: the questionnaire says ${questionnaire}, direct placement says ${direct}.`;
}

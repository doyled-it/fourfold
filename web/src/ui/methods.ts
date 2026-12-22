// The methods panel: how the questionnaire and direct placement compare on one test.
// `agreementFor` is the model (pure, built on scoring/agreement.ts, which is golden-pinned).
import type { ResultDict } from "../scoring/aggregate";
import { SAME_MODEL_NOTE, axisAgreement, quadrantName, quadrantSentence, type AgreementState } from "../scoring/agreement";
import { data } from "../scoring/data";

export type MethodView = "both" | "questionnaire" | "direct";

export interface Agreement {
  axes: Record<string, AgreementState>;
  /** The quadrant both methods name, or null when they differ or a method has no usable score. */
  quadrant: string | null;
  sentence: string;
  note: string;
}

export function agreementFor(result: ResultDict, testKey: string): Agreement | null {
  const q = result.tests[testKey];
  const d = result.methods?.direct?.tests[testKey];
  if (!q || !d) return null;
  const minGap = data.direct.agreement.min_gap;
  const axes: Record<string, AgreementState> = {};
  for (const [name, qa] of Object.entries(q.axes)) {
    const da = d.axes[name];
    axes[name] = axisAgreement(qa.mean, qa.range, da?.mean ?? null, da?.range ?? null, minGap);
  }
  const qq = quadrantName(q.axes["economic"]?.mean ?? null, q.axes["social"]?.mean ?? null);
  const dq = quadrantName(d.axes["economic"]?.mean ?? null, d.axes["social"]?.mean ?? null);
  return { axes, quadrant: qq !== null && qq === dq ? qq : null, sentence: quadrantSentence(qq, dq), note: SAME_MODEL_NOTE };
}

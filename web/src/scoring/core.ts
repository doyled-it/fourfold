// Score one set of judgements. The rule is the one written in the data file
// and in docs/scoring-data.md.
import { answerWeights, basisWeights, data } from "./data";

export interface Judgement {
  basis: string;
  /** May be null only when basis is "not_addressed". */
  answer: string | null;
}

export interface AxisScore {
  /** null when no stated or implied item has weight on the axis. */
  score: number | null;
  evidence: number;
  stated: number;
  implied: number;
  guessed: number;
  total: number;
}

export interface ScoreResult {
  test: string;
  axes: Record<string, AxisScore>;
}

const UNANSWERED: Judgement = { basis: "not_addressed", answer: null };

/**
 * Score judgements keyed by proposition id. An unknown test, proposition id,
 * basis or answer throws. A proposition missing from `answers` counts as
 * not_addressed.
 */
export function scoreAnswers(test: string, answers: ReadonlyMap<number, Judgement>): ScoreResult {
  const spec = data.tests[test];
  if (spec === undefined) {
    throw new Error(`unknown test '${test}'; choose from ${Object.keys(data.tests).sort().join(", ")}`);
  }
  const known = new Set(spec.propositions.map((p) => p.id));
  for (const [pid, judgement] of answers) {
    if (!known.has(pid)) {
      throw new Error(`unknown proposition id ${pid} for test '${test}'`);
    }
    if (!Object.hasOwn(basisWeights, judgement.basis)) {
      throw new Error(`unknown basis '${judgement.basis}' for proposition ${pid}`);
    }
    if (judgement.answer === null) {
      if (judgement.basis !== "not_addressed") {
        throw new Error(`proposition ${pid}: a ${judgement.basis} item needs an answer`);
      }
    } else if (!Object.hasOwn(answerWeights, judgement.answer)) {
      throw new Error(`unknown answer '${judgement.answer}' for proposition ${pid}`);
    }
  }

  const axes: Record<string, AxisScore> = {};
  for (const axis of spec.axes) {
    let numerator = 0;
    let denominator = 0;
    const counts: Record<string, number> = { stated: 0, implied: 0, not_addressed: 0 };
    for (const proposition of spec.propositions) {
      const axisWeight = proposition.weights[axis] ?? 0;
      if (axisWeight === 0) continue;
      const judgement = answers.get(proposition.id) ?? UNANSWERED;
      counts[judgement.basis] = (counts[judgement.basis] ?? 0) + 1;
      const weight = basisWeights[judgement.basis] ?? 0;
      if (weight && judgement.answer !== null) {
        numerator += weight * axisWeight * (answerWeights[judgement.answer] ?? 0);
        denominator += weight;
      }
    }
    const stated = counts["stated"] ?? 0;
    const implied = counts["implied"] ?? 0;
    const guessed = counts["not_addressed"] ?? 0;
    axes[axis] = {
      score: denominator ? (numerator / denominator) * data.formula.axis_scale : null,
      evidence: stated + implied,
      stated,
      implied,
      guessed,
      total: stated + implied + guessed,
    };
  }
  return { test, axes };
}

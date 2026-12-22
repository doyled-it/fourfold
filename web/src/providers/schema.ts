import { answerIds, basisIds } from "../scoring/data";

/**
 * The JSON schema of one direct-placement reply: a score for each of `ids`, a
 * number or null. The 0 to 100 bound is checked in code (validateScoresReply),
 * not here, because Anthropic rejects minimum and maximum in a response schema.
 */
export function scoresSchema(ids: readonly number[]): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      scores: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "integer", enum: [...ids] },
            score: { type: ["number", "null"] },
          },
          required: ["id", "score"],
          additionalProperties: false,
        },
      },
    },
    required: ["scores"],
    additionalProperties: false,
  };
}

/** The JSON schema of one batch reply, with exactly `ids` allowed as proposition ids. */
export function batchSchema(ids: readonly number[]): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      answers: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "integer", enum: [...ids] },
            basis: { type: "string", enum: [...basisIds] },
            quote: { type: "string" },
            answer: { type: "string", enum: [...answerIds] },
          },
          required: ["id", "basis", "quote", "answer"],
          additionalProperties: false,
        },
      },
    },
    required: ["answers"],
    additionalProperties: false,
  };
}

import { answerIds, basisIds } from "../scoring/data";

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

import { ReplyError, type Ask } from "../scoring/run";
import { errorFromResponse, ProviderError } from "./errors";
import { postJson } from "./http";
import { batchSchema, scoresSchema } from "./schema";

export interface AnthropicOptions {
  key: string;
  model: string;
  fetchImpl?: typeof fetch | undefined;
  maxTokens?: number | undefined;
}

const URL = "https://api.anthropic.com/v1/messages";
const TOOL = "answer";

/**
 * Anthropic Messages API from the browser. The answer comes back as the input
 * of a forced tool call, whose schema allows exactly the asked ids.
 */
export function createAnthropicAsk(opts: AnthropicOptions): Ask {
  return async (prompt, ids, signal, kind = "answers") => {
    const response = await postJson({
      url: URL,
      headers: {
        "x-api-key": opts.key,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: {
        model: opts.model,
        max_tokens: opts.maxTokens ?? 8192,
        temperature: 0,
        tools: [
          {
            name: TOOL,
            description: kind === "scores" ? "Record the score for each passage." : "Record the answer for each proposition.",
            input_schema: kind === "scores" ? scoresSchema(ids) : batchSchema(ids),
          },
        ],
        tool_choice: { type: "tool", name: TOOL },
        // The document sits in the prompt prefix, so caching it makes repeat calls cheaper.
        messages: [{ role: "user", content: [{ type: "text", text: prompt, cache_control: { type: "ephemeral" } }] }],
      },
      signal,
      fetchImpl: opts.fetchImpl,
    });
    if (!response.ok) throw errorFromResponse(response.status, response.text, [opts.key]);
    let parsed: unknown;
    try {
      parsed = JSON.parse(response.text);
    } catch {
      throw new ReplyError("the provider reply was not JSON");
    }
    const stop = (parsed as { stop_reason?: unknown } | null)?.stop_reason;
    if (stop === "max_tokens" || stop === "model_context_window_exceeded") {
      throw new ProviderError(
        "reply_invalid",
        `the model reply was cut off at its output limit (stop_reason ${String(stop)}); try a smaller batch size or a model with a higher output limit`,
      );
    }
    if (stop === "refusal") throw new ProviderError("reply_invalid", "the model refused to answer (stop_reason refusal)");
    const content = (parsed as { content?: unknown } | null)?.content;
    const block = Array.isArray(content)
      ? (content as { type?: string; input?: unknown }[]).find((b) => b?.type === "tool_use")
      : undefined;
    if (block === undefined) throw new ReplyError("the reply had no answer tool call");
    return block.input;
  };
}

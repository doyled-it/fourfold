import { validateScoresReply } from "../scoring/directRun";
import { ReplyError, validateReply, type Ask, type ReplyKind } from "../scoring/run";
import { createAnthropicAsk } from "./anthropic";
import { RELAY_ENABLED } from "./config";
import { abortedError, ProviderError } from "./errors";
import { createOpenAIChatAsk } from "./openaiChat";
import { safeDetail } from "./redact";
import { createRelayAsk } from "./relay";
import type { ProviderId } from "./types";

export interface CreateAskOptions {
  provider: ProviderId;
  key: string;
  model: string;
  /** OpenAI only: send the call through the Worker relay. */
  relay?: boolean | undefined;
  fetchImpl?: typeof fetch | undefined;
  /** Default '/api/relay/openai'. */
  relayUrl?: string | undefined;
  /** Output cap per call. Defaults to the wire client's own. */
  maxTokens?: number | undefined;
}

const CHAT_BASE: Record<Exclude<ProviderId, "anthropic">, string> = {
  openrouter: "https://openrouter.ai/api/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  openai: "https://api.openai.com/v1",
};

function wireFor(opts: CreateAskOptions): Ask {
  const key = opts.key.trim();
  if (opts.relay) {
    if (opts.provider !== "openai") throw new ProviderError("bad_request", "relay mode is only available for OpenAI");
    if (!RELAY_ENABLED) throw new ProviderError("bad_request", "relay mode is not available");
    return createRelayAsk({ key, model: opts.model, relayUrl: opts.relayUrl, fetchImpl: opts.fetchImpl, maxTokens: opts.maxTokens });
  }
  if (opts.provider === "anthropic") {
    return createAnthropicAsk({ key, model: opts.model, fetchImpl: opts.fetchImpl, maxTokens: opts.maxTokens });
  }
  return createOpenAIChatAsk({
    baseUrl: CHAT_BASE[opts.provider],
    headers: { Authorization: `Bearer ${key}` },
    model: opts.model,
    fetchImpl: opts.fetchImpl,
    maxTokens: opts.maxTokens,
    maxTokensField: opts.provider === "openai" ? "max_completion_tokens" : "max_tokens",
    secrets: [key],
  });
}

/**
 * Build the model call for a provider. A reply that fails to parse or validate
 * is retried once with a rejection note; a second failure throws
 * ProviderError('reply_invalid'). Transport errors are never retried here.
 */
export function createAsk(opts: CreateAskOptions): Ask {
  const wire = wireFor(opts);
  const key = opts.key.trim();

  const attempt = async (
    prompt: string,
    ids: number[],
    signal: AbortSignal | undefined,
    kind: ReplyKind,
  ): Promise<{ reply: unknown } | { reason: string }> => {
    try {
      const reply = await wire(prompt, ids, signal, kind);
      if (kind === "scores") validateScoresReply(reply, ids);
      else validateReply(reply, ids);
      return { reply };
    } catch (error) {
      if (error instanceof ReplyError) return { reason: safeDetail(error.message, [key], 300) };
      throw error;
    }
  };

  return async (prompt, ids, signal, kind = "answers") => {
    if (signal?.aborted) throw abortedError();
    const first = await attempt(prompt, ids, signal, kind);
    if ("reply" in first) return first.reply;
    if (signal?.aborted) throw abortedError();
    const note = `${prompt}\n\nYour previous reply was rejected: ${first.reason}\nReply again with only valid JSON that matches the schema.`;
    const second = await attempt(note, ids, signal, kind);
    if ("reply" in second) return second.reply;
    throw new ProviderError("reply_invalid", `the model reply was invalid twice: ${second.reason}`);
  };
}

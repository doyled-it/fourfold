import type { Ask } from "../scoring/run";
import { assertSameOriginPath } from "./endpoints";
import { createOpenAIChatAsk } from "./openaiChat";

export const DEFAULT_RELAY_URL = "/api/relay/openai";

export interface RelayOptions {
  key: string;
  model: string;
  relayUrl?: string | undefined;
  fetchImpl?: typeof fetch | undefined;
  maxTokens?: number | undefined;
}

/**
 * OpenAI through the Worker relay. Same wire format as a direct chat call, but
 * posted to the relay URL with the key in the Authorization header. The Worker
 * forwards it and does not store it.
 */
export function createRelayAsk(opts: RelayOptions): Ask {
  const endpoint = assertSameOriginPath(opts.relayUrl ?? DEFAULT_RELAY_URL, "the relay address");
  return createOpenAIChatAsk({
    baseUrl: "https://api.openai.com/v1",
    endpoint,
    headers: { Authorization: `Bearer ${opts.key}` },
    model: opts.model,
    fetchImpl: opts.fetchImpl,
    maxTokens: opts.maxTokens,
    maxTokensField: "max_completion_tokens",
    secrets: [opts.key],
  });
}

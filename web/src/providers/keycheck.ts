import { createAsk } from "./ask";
import { RELAY_ENABLED } from "./config";
import { ProviderError, type ProviderErrorKind } from "./errors";
import { safeDetail } from "./redact";
import type { ProviderId } from "./types";

export interface CheckKeyOptions {
  provider: ProviderId;
  key: string;
  model: string;
  relay?: boolean | undefined;
  fetchImpl?: typeof fetch | undefined;
  relayUrl?: string | undefined;
  signal?: AbortSignal | undefined;
}

export type CheckKeyResult =
  | { ok: true }
  | { ok: false; kind: ProviderErrorKind; message: string; suggestRelay?: boolean };

const CHECK_PROMPT =
  'This is a connection test. Reply with JSON only, for proposition id 0, exactly like this:\n{"answers":[{"id":0,"basis":"stated","quote":"ok","answer":"agree"}]}';

/**
 * One tiny call through the normal ask path. Never retries by itself via the
 * relay: an OpenAI network failure only sets `suggestRelay` so the UI can offer it.
 */
export async function checkKey(opts: CheckKeyOptions): Promise<CheckKeyResult> {
  const key = opts.key.trim();
  if (key === "") return { ok: false, kind: "invalid_key", message: "enter an API key first" };
  try {
    const ask = createAsk({
      provider: opts.provider,
      key,
      model: opts.model,
      relay: opts.relay,
      fetchImpl: opts.fetchImpl,
      relayUrl: opts.relayUrl,
      maxTokens: 200,
    });
    await ask(CHECK_PROMPT, [0], opts.signal);
    return { ok: true };
  } catch (error) {
    if (error instanceof ProviderError) {
      const result: CheckKeyResult = { ok: false, kind: error.kind, message: safeDetail(error.message, [key]) };
      if (error.kind === "network" && opts.provider === "openai" && !opts.relay && RELAY_ENABLED) {
        result.suggestRelay = true;
      }
      return result;
    }
    return { ok: false, kind: "bad_request", message: safeDetail(error instanceof Error ? error.message : String(error), [key]) };
  }
}

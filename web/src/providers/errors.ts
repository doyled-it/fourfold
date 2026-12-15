import { safeDetail } from "./redact";

export type ProviderErrorKind =
  | "invalid_key"
  | "rate_limited"
  | "network"
  | "server"
  | "bad_request"
  | "reply_invalid"
  | "aborted";

/** A failed provider call. The message and cause never contain a key. */
export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status: number | undefined;

  constructor(kind: ProviderErrorKind, message: string, status?: number) {
    super(message);
    this.name = "ProviderError";
    this.kind = kind;
    this.status = status;
  }
}

export const NETWORK_MESSAGE = "network error, possibly blocked by the provider's CORS policy, not necessarily a bad key";

const KEY_INVALID = /api[ _-]?key.{0,40}(not valid|invalid|incorrect|expired)|(invalid|incorrect).{0,40}api[ _-]?key|invalid[ _-]x-api-key|invalid_api_key|authentication_error|unauthorized/i;

/** Pull the provider's own message out of a JSON error body, or fall back to the raw text. */
export function errorText(bodyText: string): string {
  try {
    const parsed: unknown = JSON.parse(bodyText);
    const first = Array.isArray(parsed) ? parsed[0] : parsed;
    if (first !== null && typeof first === "object") {
      const err = (first as { error?: unknown }).error;
      if (typeof err === "string") return err;
      if (err !== null && typeof err === "object") {
        const message = (err as { message?: unknown }).message;
        if (typeof message === "string") return message;
      }
      const message = (first as { message?: unknown }).message;
      if (typeof message === "string") return message;
    }
  } catch {
    // not JSON
  }
  return bodyText;
}

/** Whether a provider's error body says the key is bad (Gemini and OpenAI use 400 for that). */
export function saysKeyInvalid(bodyText: string): boolean {
  return KEY_INVALID.test(errorText(bodyText)) || KEY_INVALID.test(bodyText);
}

/** Map a non-2xx response to a ProviderError. */
export function errorFromResponse(status: number, bodyText: string, secrets: readonly string[]): ProviderError {
  const detail = safeDetail(errorText(bodyText), secrets);
  const suffix = detail === "" ? "" : `: ${detail}`;
  if (status === 401 || status === 403 || saysKeyInvalid(bodyText)) {
    return new ProviderError("invalid_key", `the provider rejected the API key (HTTP ${status})${suffix}`, status);
  }
  if (status === 429) return new ProviderError("rate_limited", `rate limited (HTTP 429)${suffix}`, status);
  if (status >= 500) return new ProviderError("server", `the provider had a server error (HTTP ${status})${suffix}`, status);
  return new ProviderError("bad_request", `the provider rejected the request (HTTP ${status})${suffix}`, status);
}

export function networkError(): ProviderError {
  return new ProviderError("network", NETWORK_MESSAGE);
}

export function abortedError(): ProviderError {
  return new ProviderError("aborted", "the request was cancelled");
}

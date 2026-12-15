// Turn a failure into a plain message for the page. Everything goes through
// redact(), so a key never reaches the DOM.
import { ProviderError, type ProviderErrorKind } from "../providers/errors";
import { RELAY_ENABLED } from "../providers/config";
import { redact } from "../providers/redact";
import type { ProviderId } from "../providers/types";
import { ReplyError } from "../scoring/run";

export interface Failure {
  kind: ProviderErrorKind | "unknown";
  title: string;
  advice: string;
  /** The redacted technical detail, shown small. */
  detail: string;
  cancelled: boolean;
  suggestRelay: boolean;
}

const ADVICE: Record<ProviderErrorKind, { title: string; advice: string }> = {
  invalid_key: {
    title: "The provider rejected the key",
    advice: "Check that you copied the whole key and picked the right provider. Then try again.",
  },
  rate_limited: {
    title: "The provider is rate limiting you",
    advice: "Wait a minute and retry. A smaller run count or a different model can help.",
  },
  network: {
    title: "The request did not reach the provider",
    advice:
      "This can be a lost connection, or the provider blocking calls from a web page (CORS). It does not mean the key is wrong.",
  },
  server: {
    title: "The provider had an error",
    advice: "This is on the provider's side. Retry in a moment.",
  },
  reply_invalid: {
    title: "The model's reply was not usable",
    advice: "It answered in the wrong shape twice. Retry, or try a different model.",
  },
  bad_request: {
    title: "The provider refused the request",
    advice: "The model name may be wrong, or the document may be too long for it. Check the model and retry.",
  },
  aborted: { title: "Cancelled", advice: "The run was stopped. Nothing was kept." },
};

export function describeFailure(
  error: unknown,
  secrets: readonly string[],
  provider: ProviderId | null,
  relayOn: boolean,
): Failure {
  const detail = (text: string): string => redact(text, secrets).slice(0, 300);
  if (error instanceof ProviderError) {
    const base = ADVICE[error.kind];
    return {
      kind: error.kind,
      ...base,
      detail: error.kind === "aborted" ? "" : detail(error.message),
      cancelled: error.kind === "aborted",
      suggestRelay: error.kind === "network" && provider === "openai" && !relayOn && RELAY_ENABLED,
    };
  }
  if (error instanceof DOMException && error.name === "AbortError") {
    return { kind: "aborted", ...ADVICE.aborted, detail: "", cancelled: true, suggestRelay: false };
  }
  if (error instanceof ReplyError) {
    return { kind: "reply_invalid", ...ADVICE.reply_invalid, detail: detail(error.message), cancelled: false, suggestRelay: false };
  }
  const message = error instanceof Error ? error.message : String(error);
  return {
    kind: "unknown",
    title: "Something went wrong",
    advice: "Retry. If it keeps failing, check the document and the model name.",
    detail: detail(message),
    cancelled: false,
    suggestRelay: false,
  };
}

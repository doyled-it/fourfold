import { abortedError, networkError, ProviderError } from "./errors";

export interface PostOptions {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  signal?: AbortSignal | undefined;
  fetchImpl?: typeof fetch | undefined;
}

export interface PostResult {
  status: number;
  ok: boolean;
  text: string;
}

/** The fetch to use: the injected one, or the global one looked up at call time. */
export function pickFetch(fetchImpl?: typeof fetch): typeof fetch {
  return fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
}

/** Largest reply body read from a provider. */
export const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

function tooLarge(): ProviderError {
  return new ProviderError("server", "the provider's reply was larger than the 8 MB limit and was not read");
}

/** Read a body as text with a byte budget. Falls back to text() only when there is no stream. */
async function readBudgeted(response: Response): Promise<string> {
  const declared = Number(response.headers?.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    throw tooLarge();
  }
  if (response.body === null || response.body === undefined) return response.text();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * POST a JSON body. A thrown abort becomes kind 'aborted'; any other throw
 * (a TypeError from a blocked or failed request) becomes kind 'network'. The
 * original error is dropped because it may echo request details.
 */
export async function postJson(opts: PostOptions): Promise<PostResult> {
  if (opts.signal?.aborted) throw abortedError();
  try {
    const init: RequestInit = {
      method: "POST",
      headers: { "content-type": "application/json", ...opts.headers },
      body: JSON.stringify(opts.body),
      // A request that carries a key must never follow a redirect: x-api-key is not stripped across origins.
      redirect: "error",
    };
    if (opts.signal) init.signal = opts.signal;
    const response = await pickFetch(opts.fetchImpl)(opts.url, init);
    const text = await readBudgeted(response);
    return { status: response.status, ok: response.ok, text };
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (opts.signal?.aborted || (error as { name?: string } | null)?.name === "AbortError") throw abortedError();
    throw networkError();
  }
}

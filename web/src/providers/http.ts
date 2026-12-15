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
    };
    if (opts.signal) init.signal = opts.signal;
    const response = await pickFetch(opts.fetchImpl)(opts.url, init);
    const text = await response.text();
    return { status: response.status, ok: response.ok, text };
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (opts.signal?.aborted || (error as { name?: string } | null)?.name === "AbortError") throw abortedError();
    throw networkError();
  }
}

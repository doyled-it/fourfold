import { vi } from "vitest";
import type { Env, RateLimiter } from "../../worker/env.ts";

export const ORIGIN = "https://fourfold.example";

export interface FakeLimiter extends RateLimiter {
  keys: string[];
}

export function makeLimiter(success = true): FakeLimiter {
  const keys: string[] = [];
  return {
    keys,
    async limit({ key }) {
      keys.push(key);
      return { success };
    },
  };
}

export interface TestEnv extends Env {
  fetchLimiter: FakeLimiter;
  relayLimiter: FakeLimiter;
}

export function makeEnv(overrides: Partial<Env> = {}): TestEnv {
  const fetchLimiter = makeLimiter();
  const relayLimiter = makeLimiter();
  const env = {
    RELAY_ENABLED: "true",
    PROXY_ENABLED: "true",
    FETCH_LIMITER: fetchLimiter,
    RELAY_LIMITER: relayLimiter,
    ASSETS: {
      fetch: async () => new Response("<h1>app</h1>", { headers: { "content-type": "text/html" } }),
    },
    fetchLimiter,
    relayLimiter,
    ...overrides,
  } as unknown as TestEnv;
  return env;
}

export function post(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json", ...headers },
    body: text,
  });
}

export type FetchFake = ReturnType<typeof stubFetch>;

/** Replace global fetch with a fake that answers from `handler` and records calls. */
export function stubFetch(
  handler: (url: string, init: RequestInit) => Response | Promise<Response>,
) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fake = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init: init ?? {} });
    return handler(url, init ?? {});
  });
  vi.stubGlobal("fetch", fake);
  return { calls, fake };
}

export function html(body: string, type = "text/html; charset=utf-8", status = 200): Response {
  return new Response(body, { status, headers: { "content-type": type } });
}

export function redirect(location: string, status = 302): Response {
  return new Response(null, { status, headers: { location } });
}

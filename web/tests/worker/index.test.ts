import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index.ts";
import { CSP } from "../../worker/headers.ts";
import { ORIGIN, makeEnv, post, stubFetch, html } from "./helpers.ts";

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

afterEach(() => vi.unstubAllGlobals());

function expectSecurityHeaders(res: Response) {
  expect(res.headers.get("content-security-policy")).toBe(CSP);
  expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("cross-origin-opener-policy")).toBe("same-origin");
  expect(res.headers.get("permissions-policy")).toBe("camera=(), microphone=(), geolocation=()");
}

describe("worker routing", () => {
  it("serves assets with security headers and without forcing no-store", async () => {
    const env = makeEnv();
    const req = new Request(`${ORIGIN}/`);
    const seen: Request[] = [];
    env.ASSETS = {
      fetch: async (r: Request) => {
        seen.push(r);
        return new Response("<h1>app</h1>", { headers: { "content-type": "text/html" } });
      },
    } as unknown as Fetcher;
    const res = await worker.fetch(req, env, ctx);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<h1>app</h1>");
    expect(seen[0]).toBe(req);
    expectSecurityHeaders(res);
    expect(res.headers.get("cache-control")).not.toBe("no-store");
  });

  it("keeps a 404 from assets and still adds headers", async () => {
    const env = makeEnv();
    env.ASSETS = { fetch: async () => new Response("nope", { status: 404 }) } as unknown as Fetcher;
    const res = await worker.fetch(new Request(`${ORIGIN}/missing.js`), env, ctx);
    expect(res.status).toBe(404);
    expectSecurityHeaders(res);
  });

  it("returns 404 JSON with headers and no-store under /api", async () => {
    for (const path of ["/api/nope", "/api", "/api/", "/api/fetch/"]) {
      const res = await worker.fetch(new Request(`${ORIGIN}${path}`), makeEnv(), ctx);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("content-type")).toContain("application/json");
      expect(await res.json()).toMatchObject({ error: "not_found" });
      expectSecurityHeaders(res);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("does not treat /apix as an API path", async () => {
    const res = await worker.fetch(new Request(`${ORIGIN}/apix`), makeEnv(), ctx);
    expect(res.status).toBe(200);
  });

  it("routes POST /api/fetch to the proxy and applies headers", async () => {
    const res = await worker.fetch(
      post("/api/fetch", { url: "http://127.0.0.1/" }, { origin: "https://evil.example" }),
      makeEnv(),
      ctx,
    );
    expect(res.status).toBe(403);
    expectSecurityHeaders(res);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("routes POST /api/fetch end to end", async () => {
    stubFetch(() => html("hello"));
    const res = await worker.fetch(post("/api/fetch", { url: "https://example.com/" }), makeEnv(), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ text: "hello", url: "https://example.com/" });
  });

  it("routes POST /api/relay/openai and applies headers", async () => {
    const res = await worker.fetch(post("/api/relay/openai", {}), makeEnv(), ctx);
    expect(res.status).toBe(400);
    expectSecurityHeaders(res);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 405 for GET on known API routes", async () => {
    for (const path of ["/api/fetch", "/api/relay/openai"]) {
      const res = await worker.fetch(new Request(`${ORIGIN}${path}`), makeEnv(), ctx);
      expect(res.status).toBe(405);
      expect(res.headers.get("allow")).toBe("POST");
    }
  });

  it("returns a generic 500 JSON if a handler throws", async () => {
    const env = makeEnv();
    env.FETCH_LIMITER = {
      limit: async () => {
        throw new Error("sk-secret-should-not-leak-1234567890");
      },
    };
    const res = await worker.fetch(post("/api/fetch", { url: "https://example.com/" }), env, ctx);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("sk-secret");
    expectSecurityHeaders(res);
  });
});

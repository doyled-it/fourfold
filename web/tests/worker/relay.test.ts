import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleRelay } from "../../worker/relay.ts";
import { ORIGIN, makeEnv, makeLimiter, post, stubFetch } from "./helpers.ts";

const KEY = "sk-proj-abcdefghijklmnopqrstuvwxyz0123456789";
const AUTH = `Bearer ${KEY}`;
const BODY = JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: "hi" }] });
const URL_UPSTREAM = "https://api.openai.com/v1/chat/completions";

const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));

beforeEach(() => spies.forEach((s) => s.mockClear()));
afterEach(() => {
  vi.unstubAllGlobals();
  // Nothing may ever reach the console, and certainly not the key.
  for (const s of spies) expect(s).not.toHaveBeenCalled();
});

function ok(body: unknown = { id: "chatcmpl-1" }, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

async function call(req: Request, env = makeEnv()) {
  const res = await handleRelay(req, env);
  return { res, text: await res.text() };
}

describe("relay forwarding", () => {
  it("forwards only the key and the JSON body to the fixed URL", async () => {
    const f = stubFetch(() => ok());
    const req = post("/api/relay/openai", BODY, {
      authorization: AUTH,
      cookie: "session=abc",
      "x-forwarded-for": "9.9.9.9",
      "cf-connecting-ip": "9.9.9.9",
      referer: "https://fourfold.example/",
      "openai-organization": "org-evil",
      "x-custom": "1",
    });
    const { res, text } = await call(req);
    expect(res.status).toBe(200);
    expect(JSON.parse(text)).toEqual({ id: "chatcmpl-1" });
    expect(f.calls).toHaveLength(1);
    const { url, init } = f.calls[0]!;
    expect(url).toBe(URL_UPSTREAM);
    expect(init.method).toBe("POST");
    expect(init.body).toBe(BODY);
    expect(init.redirect).toBe("manual");
    const h = new Headers(init.headers);
    expect([...h.keys()].sort()).toEqual(["authorization", "content-type"]);
    expect(h.get("authorization")).toBe(AUTH);
    expect(h.get("content-type")).toBe("application/json");
  });

  it("ignores any path or query on the request and always posts to the fixed URL", async () => {
    const f = stubFetch(() => ok());
    const req = new Request(`${ORIGIN}/api/relay/openai?url=https://evil.example/&x=1`, {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "application/json", authorization: AUTH },
      body: BODY,
    });
    await call(req);
    expect(f.calls[0]!.url).toBe(URL_UPSTREAM);
  });

  it("passes upstream status and JSON through with no-store", async () => {
    stubFetch(() => ok({ error: { message: "rate limited" } }, 429));
    const { res, text } = await call(post("/api/relay/openai", BODY, { authorization: AUTH }));
    expect(res.status).toBe(429);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(JSON.parse(text)).toEqual({ error: { message: "rate limited" } });
  });

  it("redacts the key and any key-shaped string in a pass-through error body", async () => {
    stubFetch(() =>
      ok(
        {
          error: {
            message: `Incorrect API key provided: ${KEY}. Also sk-other-zzzzzzzzzzzzzzzzzzzz1234 and sk-abcd1234`,
          },
        },
        401,
      ),
    );
    const { res, text } = await call(post("/api/relay/openai", BODY, { authorization: AUTH }));
    expect(res.status).toBe(401);
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("sk-other");
    expect(text).not.toContain("sk-abcd1234");
    expect(() => JSON.parse(text)).not.toThrow();
    expect(text).toContain("[redacted]");
  });
});

describe("relay input validation", () => {
  it.each([
    ["missing", undefined],
    ["wrong scheme", `Basic ${KEY}`],
    ["lowercase bearer", `bearer ${KEY}`],
    ["not an sk key", "Bearer abcdefghijklmnopqrstuvwxyz0123"],
    ["too short", "Bearer sk-short"],
    ["trailing junk", `${AUTH} extra`],
    ["bad characters", "Bearer sk-abcdefghijklmnopqrstuvwxyz!!!!"],
  ])("rejects an Authorization header that is %s", async (_n, auth) => {
    const f = stubFetch(() => ok());
    const headers: Record<string, string> = auth ? { authorization: auth } : {};
    const { res, text } = await call(post("/api/relay/openai", BODY, headers));
    expect(res.status).toBe(400);
    expect(JSON.parse(text).error).toBe("bad_authorization");
    expect(f.calls).toHaveLength(0);
    if (auth) expect(text).not.toContain(auth);
  });

  it("rejects a body that is not JSON", async () => {
    const f = stubFetch(() => ok());
    const { res, text } = await call(post("/api/relay/openai", "{nope", { authorization: AUTH }));
    expect(res.status).toBe(400);
    expect(JSON.parse(text).error).toBe("bad_body");
    expect(f.calls).toHaveLength(0);
  });

  it("rejects a non-JSON content type", async () => {
    const f = stubFetch(() => ok());
    const { res } = await call(post("/api/relay/openai", BODY, { authorization: AUTH, "content-type": "text/plain" }));
    expect(res.status).toBe(415);
    expect(f.calls).toHaveLength(0);
  });

  it("rejects a body over 4 MB with 413, and accepts one just under", async () => {
    const f = stubFetch(() => ok());
    const big = JSON.stringify({ pad: "a".repeat(4 * 1024 * 1024 + 10) });
    const over = await call(post("/api/relay/openai", big, { authorization: AUTH }));
    expect(over.res.status).toBe(413);
    expect(f.calls).toHaveLength(0);
    const nearly = JSON.stringify({ pad: "a".repeat(4 * 1024 * 1024 - 100) });
    const fine = await call(post("/api/relay/openai", nearly, { authorization: AUTH }));
    expect(fine.res.status).toBe(200);
  });

  it("returns 405 for GET", async () => {
    const res = await handleRelay(new Request(`${ORIGIN}/api/relay/openai`), makeEnv());
    expect(res.status).toBe(405);
  });
});

describe("relay gates", () => {
  it("returns 503 unless RELAY_ENABLED is exactly true", async () => {
    for (const v of ["false", "", undefined]) {
      const f = stubFetch(() => ok());
      const { res } = await call(post("/api/relay/openai", BODY, { authorization: AUTH }), makeEnv({ RELAY_ENABLED: v as string }));
      expect(res.status).toBe(503);
      expect(f.calls).toHaveLength(0);
    }
  });

  it("returns 429 with Retry-After when rate limited", async () => {
    const f = stubFetch(() => ok());
    const env = makeEnv();
    env.RELAY_LIMITER = makeLimiter(false);
    const { res } = await call(post("/api/relay/openai", BODY, { authorization: AUTH }), env);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(f.calls).toHaveLength(0);
  });

  it("keys the relay limiter on CF-Connecting-IP and not on the fetch limiter", async () => {
    stubFetch(() => ok());
    const env = makeEnv();
    await call(post("/api/relay/openai", BODY, { authorization: AUTH, "cf-connecting-ip": "198.51.100.4" }), env);
    expect(env.relayLimiter.keys).toEqual(["198.51.100.4"]);
    expect(env.fetchLimiter.keys).toEqual([]);
  });

  it.each([
    ["foreign Origin", { origin: "https://evil.example" }],
    ["cross-site Sec-Fetch-Site", { "sec-fetch-site": "cross-site" }],
  ])("rejects %s with 403", async (_n, extra) => {
    const f = stubFetch(() => ok());
    const { res } = await call(post("/api/relay/openai", BODY, { authorization: AUTH, ...extra }));
    expect(res.status).toBe(403);
    expect(f.calls).toHaveLength(0);
  });

  it("does not touch the limiter or reveal the kill switch for a rejected origin", async () => {
    stubFetch(() => ok());
    const env = makeEnv({ RELAY_ENABLED: "false" });
    const { res } = await call(
      post("/api/relay/openai", BODY, { authorization: AUTH, origin: "https://evil.example" }),
      env,
    );
    expect(res.status).toBe(403);
    expect(env.relayLimiter.keys).toEqual([]);
  });

  it("rejects a missing Origin with 403", async () => {
    const f = stubFetch(() => ok());
    const req = new Request(`${ORIGIN}/api/relay/openai`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: AUTH },
      body: BODY,
    });
    const { res } = await call(req);
    expect(res.status).toBe(403);
    expect(f.calls).toHaveLength(0);
  });
});

describe("relay never leaks the key", () => {
  it("returns a generic error when fetch throws a key-bearing error", async () => {
    stubFetch(() => {
      throw new TypeError(`network down while sending ${AUTH}`);
    });
    const { res, text } = await call(post("/api/relay/openai", BODY, { authorization: AUTH }));
    expect(res.status).toBe(502);
    expect(JSON.parse(text).error).toBe("relay_failed");
    expect(text).not.toContain(KEY);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("returns a generic error for a non-JSON upstream body", async () => {
    stubFetch(() => new Response(`<html>bad gateway for ${KEY}</html>`, { status: 502 }));
    const { res, text } = await call(post("/api/relay/openai", BODY, { authorization: AUTH }));
    expect(res.status).toBe(502);
    expect(text).not.toContain(KEY);
    expect(JSON.parse(text).error).toBe("relay_failed");
  });

  it("aborts an oversized streamed upstream body with the generic error", async () => {
    const CHUNK = 64 * 1024;
    const state = { pulled: 0, cancelled: false };
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          state.pulled += 1;
          controller.enqueue(new Uint8Array(CHUNK).fill(0x20));
        },
        cancel() {
          state.cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );
    stubFetch(() => new Response(stream, { headers: { "content-type": "application/json" } }));
    const { res, text } = await call(post("/api/relay/openai", BODY, { authorization: AUTH }));
    expect(res.status).toBe(502);
    expect(JSON.parse(text).error).toBe("relay_failed");
    expect(state.cancelled).toBe(true);
    expect(state.pulled * CHUNK).toBeLessThanOrEqual(4 * 1024 * 1024 + 2 * CHUNK);
  });

  it("does not follow or pass on an upstream redirect", async () => {
    stubFetch(() => new Response(null, { status: 302, headers: { location: "https://evil.example/" } }));
    const { res, text } = await call(post("/api/relay/openai", BODY, { authorization: AUTH }));
    expect(res.status).toBe(502);
    expect(res.headers.get("location")).toBeNull();
    expect(text).not.toContain("evil.example");
  });

  it("never puts the key in a response header", async () => {
    stubFetch(() => new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json", "x-echo": AUTH } }));
    const { res } = await call(post("/api/relay/openai", BODY, { authorization: AUTH }));
    expect(res.headers.get("x-echo")).toBeNull();
    for (const [, v] of res.headers) expect(v).not.toContain(KEY);
  });
});

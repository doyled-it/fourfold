import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleFetch } from "../../worker/fetch-proxy.ts";
import { ORIGIN, html, makeEnv, makeLimiter, post, redirect, stubFetch } from "./helpers.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function run(url: unknown, env = makeEnv(), headers: Record<string, string> = {}) {
  const res = await handleFetch(post("/api/fetch", { url }, headers), env);
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { res, text, json };
}

describe("fetch proxy: kill switch, method, rate limit", () => {
  it("returns 503 unless PROXY_ENABLED is exactly true", async () => {
    for (const v of ["false", "", undefined, "TRUE"]) {
      const f = stubFetch(() => html("x"));
      const { res, json } = await run("https://example.com/", makeEnv({ PROXY_ENABLED: v as string }));
      expect(res.status).toBe(503);
      expect(json.error).toBe("disabled");
      expect(f.calls).toHaveLength(0);
    }
  });

  it("returns 405 for non-POST", async () => {
    const res = await handleFetch(new Request(`${ORIGIN}/api/fetch`), makeEnv());
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });

  it("returns 429 with Retry-After when the limiter denies, before any work", async () => {
    const f = stubFetch(() => html("x"));
    const env = makeEnv();
    env.FETCH_LIMITER = makeLimiter(false);
    const { res, json } = await run("https://example.com/", env);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(json.error).toBe("rate_limited");
    expect(f.calls).toHaveLength(0);
  });

  it("keys the limiter on CF-Connecting-IP and falls back to unknown", async () => {
    stubFetch(() => html("x"));
    const env = makeEnv();
    await run("https://example.com/", env, { "cf-connecting-ip": "203.0.113.9" });
    await run("https://example.com/", env);
    expect(env.fetchLimiter.keys).toEqual(["203.0.113.9", "unknown"]);
  });

  it("returns 503 when the limiter binding is missing", async () => {
    const env = makeEnv();
    delete (env as any).FETCH_LIMITER;
    const { res } = await run("https://example.com/", env);
    expect(res.status).toBe(503);
  });
});

describe("fetch proxy: same origin", () => {
  it.each([
    ["missing Origin", {}, true],
    ["foreign Origin", { origin: "https://evil.example" }, false],
    ["null Origin", { origin: "null" }, false],
    ["same Origin but cross-site Sec-Fetch-Site", { "sec-fetch-site": "cross-site" }, false],
    ["same Origin but same-site Sec-Fetch-Site", { "sec-fetch-site": "same-site" }, false],
  ])("rejects %s", async (_n, extra, dropOrigin) => {
    const f = stubFetch(() => html("x"));
    const req = post("/api/fetch", { url: "https://example.com/" }, extra);
    let r = req;
    if (dropOrigin) {
      r = new Request(req.url, { method: "POST", body: JSON.stringify({ url: "https://example.com/" }) });
    }
    const res = await handleFetch(r, makeEnv());
    expect(res.status).toBe(403);
    expect((await res.json() as any).error).toBe("forbidden_origin");
    expect(f.calls).toHaveLength(0);
  });

  it("does not touch the limiter or reveal the kill switch for a rejected origin", async () => {
    stubFetch(() => html("x"));
    const env = makeEnv({ PROXY_ENABLED: "false" });
    const { res } = await run("https://example.com/", env, { origin: "https://evil.example" });
    expect(res.status).toBe(403);
    expect(env.fetchLimiter.keys).toEqual([]);
  });

  it("accepts same Origin with or without Sec-Fetch-Site same-origin", async () => {
    stubFetch(() => html("ok"));
    expect((await run("https://example.com/")).res.status).toBe(200);
    expect((await run("https://example.com/", makeEnv(), { "sec-fetch-site": "same-origin" })).res.status).toBe(200);
  });
});

describe("fetch proxy: request body", () => {
  it("rejects bodies over 4 KB", async () => {
    const f = stubFetch(() => html("x"));
    const { res, json } = await run("https://example.com/" + "a".repeat(5000));
    expect(res.status).toBe(413);
    expect(json.error).toBe("request_too_large");
    expect(f.calls).toHaveLength(0);
  });

  it.each([
    ["not JSON", "{nope"],
    ["no url", "{}"],
    ["url not a string", '{"url": 5}'],
    ["unparseable url", '{"url": "not a url"}'],
  ])("rejects %s with 400", async (_n, body) => {
    const res = await handleFetch(post("/api/fetch", body), makeEnv());
    expect(res.status).toBe(400);
  });
});

describe("fetch proxy: SSRF guards", () => {
  const blocked = [
    "http://127.0.0.1/",
    "http://127.0.0.1:80/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[2001:db8::1]/",
    "http://2130706433/",
    "http://0x7f.1/",
    "http://0x7f000001/",
    "http://0177.0.0.1/",
    "http://017700000001/",
    "http://127.1/",
    "http://10.0.0.1/",
    "http://169.254.169.254/latest/meta-data",
    "http://8.8.8.8/",
    "http://example.0x7f/",
    "http://localhost/",
    "http://localhost:8080/",
    "http://LOCALHOST/",
    "http://localhost./",
    "http://printer.local/",
    "http://svc.internal/",
    "http://foo.localhost/",
    "http://router.lan/",
    "http://nas.home/",
    "http://intranet.corp/",
    "http://intranet/",
    "http://user:pw@example.com/",
    "http://user@example.com/",
    "http://:pw@example.com/",
    "ftp://example.com/",
    "file:///etc/passwd",
    "gopher://example.com/",
    "javascript:alert(1)",
    "http://example.com:8080/",
    "https://example.com:22/",
    "http://example.com:0/",
  ];

  it.each(blocked)("blocks %s without fetching", async (url) => {
    const f = stubFetch(() => html("secret"));
    const { res, json } = await run(url);
    expect(res.status).toBe(400);
    expect(json.error).toBe("blocked_url");
    expect(f.calls).toHaveLength(0);
  });

  it("allows explicit ports 80 and 443 and a trailing-dot public host", async () => {
    const f = stubFetch(() => html("ok"));
    for (const url of ["http://example.com:80/p", "https://example.com:443/p", "http://example.com:443/", "https://example.com./"]) {
      const { res } = await run(url);
      expect(res.status, url).toBe(200);
    }
    expect(f.calls).toHaveLength(4);
  });

  it("never echoes the target query string in an error", async () => {
    stubFetch(() => html("x"));
    const { text } = await run("http://127.0.0.1/?token=abc123SECRET");
    expect(text).not.toContain("abc123SECRET");
    expect(text).not.toContain("token");
    stubFetch(() => {
      throw new TypeError("fetch failed for https://example.com/?token=abc123SECRET");
    });
    const failed = await run("https://example.com/?token=abc123SECRET");
    expect(failed.res.status).toBe(502);
    expect(failed.text).not.toContain("abc123SECRET");
    stubFetch(() => html("nope", "text/html", 404));
    const notFound = await run("https://example.com/?token=abc123SECRET");
    expect(notFound.res.status).toBe(502);
    expect(notFound.text).not.toContain("abc123SECRET");
  });
});

describe("fetch proxy: redirects", () => {
  it("re-validates every hop: a redirect to an internal host on hop 2 is blocked", async () => {
    const f = stubFetch((url) => {
      if (url === "https://example.com/a") return redirect("https://example.org/b");
      return redirect("http://127.0.0.1/admin");
    });
    const { res, json } = await run("https://example.com/a");
    expect(res.status).toBe(400);
    expect(json.error).toBe("blocked_redirect");
    expect(f.calls.map((c) => c.url)).toEqual(["https://example.com/a", "https://example.org/b"]);
  });

  it("blocks redirects to a userinfo URL and to a non-http scheme", async () => {
    stubFetch(() => redirect("http://u:p@example.org/"));
    expect((await run("https://example.com/")).json.error).toBe("blocked_redirect");
    stubFetch(() => redirect("file:///etc/passwd"));
    expect((await run("https://example.com/")).json.error).toBe("blocked_redirect");
  });

  it("follows relative redirects and reports the final URL", async () => {
    const f = stubFetch((url) =>
      url === "https://example.com/a" ? redirect("/b?x=1", 301) : html("<p>final</p>"),
    );
    const { res, json } = await run("https://example.com/a");
    expect(res.status).toBe(200);
    expect(json.url).toBe("https://example.com/b?x=1");
    expect(json.text).toBe("<p>final</p>");
    expect(f.calls.every((c) => c.init.redirect === "manual")).toBe(true);
  });

  it("follows three redirects", async () => {
    const f = stubFetch((url) => {
      const n = Number(url.split("/").pop());
      return n < 3 ? redirect(`/${n + 1}`) : html("done");
    });
    const { res, json } = await run("https://example.com/0");
    expect(res.status).toBe(200);
    expect(json.text).toBe("done");
    expect(f.calls).toHaveLength(4);
  });

  it("rejects a fourth redirect", async () => {
    const f = stubFetch((url) => redirect(`/${Number(url.split("/").pop()) + 1}`));
    const { res, json } = await run("https://example.com/0");
    expect(res.status).toBe(502);
    expect(json.error).toBe("too_many_redirects");
    expect(f.calls).toHaveLength(4);
  });

  it("treats a redirect without Location as an upstream error", async () => {
    stubFetch(() => new Response(null, { status: 302 }));
    const { res, json } = await run("https://example.com/");
    expect(res.status).toBe(502);
    expect(json.error).toBe("upstream_error");
  });
});

describe("fetch proxy: outgoing request", () => {
  it("sends only a fixed User-Agent and Accept, no cookies, Authorization or forwarded headers", async () => {
    const f = stubFetch(() => html("ok"));
    await run("https://example.com/", makeEnv(), {
      cookie: "session=1",
      authorization: "Bearer sk-abcdefghijklmnopqrstuvwxyz",
      referer: "https://fourfold.example/page",
      "x-forwarded-for": "1.2.3.4",
      "cf-connecting-ip": "1.2.3.4",
    });
    expect(f.calls).toHaveLength(1);
    const init = f.calls[0]!.init;
    expect(init.method).toBe("GET");
    expect(init.body ?? null).toBeNull();
    const h = new Headers(init.headers);
    expect([...h.keys()].sort()).toEqual(["accept", "user-agent"]);
    expect(h.get("user-agent")).toBe("fourfold-fetch/1 (+https://fourfold.doyled-it.com)");
  });
});

describe("fetch proxy: content type", () => {
  it.each(["text/html", "text/plain", "text/markdown", "application/xhtml+xml", "TEXT/HTML; charset=utf-8", "text/plain ; format=flowed"])(
    "accepts %s",
    async (type) => {
      stubFetch(() => html("body", type));
      const { res, json } = await run("https://example.com/");
      expect(res.status).toBe(200);
      expect(json.contentType).toBe(type.split(";")[0]!.trim().toLowerCase());
    },
  );

  it.each(["application/pdf", "application/json", "image/png", "application/octet-stream", "text/css", ""])(
    "rejects %j with 415 and a helpful message",
    async (type) => {
      const headers = new Headers();
      if (type) headers.set("content-type", type);
      stubFetch(() => new Response(new Uint8Array([120]), { headers }));
      const { res, json } = await run("https://example.com/");
      expect(res.status).toBe(415);
      expect(json.error).toBe("unsupported_content_type");
      expect(json.message).toMatch(/only text and html pages work/i);
      expect(json.message).toMatch(/upload/i);
    },
  );

  it("returns an upstream error for a non-2xx status", async () => {
    stubFetch(() => html("gone", "text/html", 404));
    const { res, json } = await run("https://example.com/");
    expect(res.status).toBe(502);
    expect(json.error).toBe("upstream_error");
    expect(json.message).toContain("404");
  });
});

describe("fetch proxy: response shape and decoding", () => {
  it("returns url, contentType, text, truncated false and bytes", async () => {
    stubFetch(() => html("héllo", "text/plain"));
    const { res, json } = await run("https://example.com/a?b=1");
    expect(res.status).toBe(200);
    expect(json).toEqual({
      url: "https://example.com/a?b=1",
      contentType: "text/plain",
      text: "héllo",
      truncated: false,
      bytes: new TextEncoder().encode("héllo").length,
    });
  });

  it("decodes with the charset from the header", async () => {
    const bytes = new Uint8Array([0x63, 0x61, 0x66, 0xe9]); // "café" in latin1
    stubFetch(() => new Response(bytes, { headers: { "content-type": "text/plain; charset=iso-8859-1" } }));
    expect((await run("https://example.com/")).json.text).toBe("café");
  });

  it("decodes with the meta charset when the header has none", async () => {
    const prefix = new TextEncoder().encode('<html><head><meta charset="iso-8859-1"></head><body>caf');
    const bytes = new Uint8Array([...prefix, 0xe9]);
    stubFetch(() => new Response(bytes, { headers: { "content-type": "text/html" } }));
    expect((await run("https://example.com/")).json.text).toContain("café");
  });

  it("decodes http-equiv meta charset", async () => {
    const prefix = new TextEncoder().encode(
      '<meta http-equiv="Content-Type" content="text/html; charset=windows-1252"><p>caf',
    );
    stubFetch(() => new Response(new Uint8Array([...prefix, 0xe9]), { headers: { "content-type": "text/html" } }));
    expect((await run("https://example.com/")).json.text).toContain("café");
  });

  it("defaults to utf-8 and survives an unknown charset label", async () => {
    stubFetch(() => html("naïve ☃", "text/html"));
    expect((await run("https://example.com/")).json.text).toBe("naïve ☃");
    stubFetch(() => html("plain", "text/html; charset=no-such-charset"));
    expect((await run("https://example.com/")).json.text).toBe("plain");
  });
});

describe("fetch proxy: size cap", () => {
  const CHUNK = 64 * 1024;
  const CAP = 2 * 1024 * 1024;

  function endlessBody() {
    const state = { pulled: 0, cancelled: false };
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          state.pulled += 1;
          controller.enqueue(new Uint8Array(CHUNK).fill(0x61));
        },
        cancel() {
          state.cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );
    return { state, stream };
  }

  it("aborts an oversized streamed body early with 413", async () => {
    const { state, stream } = endlessBody();
    stubFetch(() => new Response(stream, { headers: { "content-type": "text/plain" } }));
    const { res, json } = await run("https://example.com/");
    expect(res.status).toBe(413);
    expect(json.error).toBe("response_too_large");
    expect(state.cancelled).toBe(true);
    expect(state.pulled * CHUNK).toBeLessThanOrEqual(CAP + 2 * CHUNK);
  });

  it("rejects up front when Content-Length is over the cap", async () => {
    const { state, stream } = endlessBody();
    stubFetch(
      () => new Response(stream, { headers: { "content-type": "text/plain", "content-length": String(CAP + 1) } }),
    );
    const { res } = await run("https://example.com/");
    expect(res.status).toBe(413);
    expect(state.pulled).toBe(0);
  });

  it("accepts a body of exactly the cap", async () => {
    stubFetch(() => new Response("a".repeat(CAP), { headers: { "content-type": "text/plain" } }));
    const { res, json } = await run("https://example.com/");
    expect(res.status).toBe(200);
    expect(json.bytes).toBe(CAP);
  });
});

describe("fetch proxy: timeout and network failure", () => {
  it("returns 504 after 10 seconds", async () => {
    vi.useFakeTimers();
    stubFetch(
      (_u, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const pending = run("https://example.com/");
    await vi.advanceTimersByTimeAsync(9_999);
    let settled = false;
    void pending.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const { res, json } = await pending;
    expect(res.status).toBe(504);
    expect(json.error).toBe("timeout");
  });

  it("returns 504 when the body stalls past the deadline", async () => {
    vi.useFakeTimers();
    stubFetch((_u, init) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          init.signal!.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
        },
      });
      return new Response(stream, { headers: { "content-type": "text/plain" } });
    });
    const pending = run("https://example.com/");
    await vi.advanceTimersByTimeAsync(10_000);
    const { res, json } = await pending;
    expect(res.status).toBe(504);
    expect(json.error).toBe("timeout");
  });

  it("returns a generic 502 when fetch throws", async () => {
    stubFetch(() => {
      throw new TypeError("connection refused");
    });
    const { res, json } = await run("https://example.com/");
    expect(res.status).toBe(502);
    expect(json.error).toBe("fetch_failed");
  });
});

import { describe, expect, it } from "vitest";
import { CSP, applySecurityHeaders } from "../../worker/headers.ts";

describe("security headers", () => {
  it("exports the exact CSP", () => {
    expect(CSP).toBe(
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; " +
        "img-src 'self' data: blob:; font-src 'self'; worker-src 'self' blob:; " +
        "connect-src 'self' https://api.anthropic.com https://openrouter.ai " +
        "https://generativelanguage.googleapis.com https://api.openai.com; " +
        "base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'",
    );
  });

  it("sets the fixed headers and keeps status and body", async () => {
    const res = applySecurityHeaders(new Response("hi", { status: 201 }), false);
    expect(res.status).toBe(201);
    expect(await res.text()).toBe("hi");
    expect(res.headers.get("content-security-policy")).toBe(CSP);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(res.headers.get("permissions-policy")).toBe("camera=(), microphone=(), geolocation=()");
  });

  it("sets no-store only for API responses", () => {
    expect(applySecurityHeaders(new Response("x"), true).headers.get("cache-control")).toBe("no-store");
    const asset = new Response("x", { headers: { "cache-control": "max-age=60" } });
    expect(applySecurityHeaders(asset, false).headers.get("cache-control")).toBe("max-age=60");
  });

  it("copes with immutable headers on a redirect response", () => {
    const res = applySecurityHeaders(Response.redirect("https://x.example/", 302), false);
    expect(res.status).toBe(302);
    expect(res.headers.get("content-security-policy")).toBe(CSP);
  });
});

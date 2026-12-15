import { describe, expect, it } from "vitest";
import { extractUrl } from "../../src/extract/url";
import { ExtractError } from "../../src/extract/types";
import { parseHtml } from "./parse";

interface Call {
  input: string;
  init: RequestInit;
}

function fakeFetch(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input: String(input), init: init ?? {} });
    return respond();
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const ok = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

const PROSE = "Some real prose about markets and families. ".repeat(20);

describe("extractUrl", () => {
  it("posts the URL to the same-origin fetch route", async () => {
    const { fetchImpl, calls } = fakeFetch(() =>
      ok({ url: "https://example.com/a", contentType: "text/plain; charset=utf-8", text: "Hello there" }),
    );
    await extractUrl("https://example.com/a", { fetchImpl, parseHtml });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.input).toBe("/api/fetch");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ url: "https://example.com/a" });
    expect(new Headers(calls[0]?.init.headers).get("content-type")).toBe("application/json");
  });

  it("routes text/plain and text/markdown through extractText", async () => {
    for (const contentType of ["text/plain", "text/markdown; charset=utf-8"]) {
      const { fetchImpl } = fakeFetch(() => ok({ url: "https://example.com/n", contentType, text: "A line\r\nand more" }));
      const doc = await extractUrl("https://example.com/n", { fetchImpl, parseHtml });
      expect(doc).toMatchObject({ kind: "url", text: "A line\nand more", source: "https://example.com/n" });
    }
  });

  it("routes text/html and xhtml through extractHtml", async () => {
    const page = `<html><head><title>Post</title></head><body><article><p>${PROSE}</p><p>${PROSE}</p></article></body></html>`;
    for (const contentType of ["text/html; charset=utf-8", "application/xhtml+xml"]) {
      const { fetchImpl } = fakeFetch(() => ok({ url: "https://example.com/p", contentType, text: page }));
      const doc = await extractUrl("https://example.com/p", { fetchImpl, parseHtml });
      expect(doc.kind).toBe("url");
      expect(doc.source).toBe("https://example.com/p");
      expect(doc.text).toContain("Some real prose");
    }
  });

  it("uses the final URL from the reply as the source", async () => {
    const { fetchImpl } = fakeFetch(() => ok({ url: "https://example.com/final", contentType: "text/plain", text: "x" }));
    const doc = await extractUrl("https://example.com/start", { fetchImpl, parseHtml });
    expect(doc.source).toBe("https://example.com/final");
  });

  const statuses: Array<[number, RegExp]> = [
    [403, /refused/],
    [413, /2 MB/],
    [415, /not a web page or text file/],
    [429, /Too many/],
    [503, /unavailable/],
    [504, /too long/],
    [500, /answered 500/],
  ];
  for (const [status, pattern] of statuses) {
    it(`maps a ${status} from the Worker to a plain sentence`, async () => {
      const { fetchImpl } = fakeFetch(() => new Response(JSON.stringify({ error: "x" }), { status }));
      const err = await extractUrl("https://example.com/a", { fetchImpl, parseHtml }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ExtractError);
      expect((err as Error).message).toMatch(pattern);
    });
  }

  it("maps a network failure to a could-not-reach message", async () => {
    const { fetchImpl } = fakeFetch(() => {
      throw new TypeError("Failed to fetch");
    });
    await expect(extractUrl("https://example.com/a", { fetchImpl, parseHtml })).rejects.toThrow(
      /Could not reach the fetch service/,
    );
  });

  it("rejects a reply that is not JSON or lacks text", async () => {
    const bad = fakeFetch(() => new Response("<html>oops</html>", { status: 200 }));
    await expect(extractUrl("https://example.com/a", { fetchImpl: bad.fetchImpl, parseHtml })).rejects.toThrow(
      /unreadable reply/,
    );
    const missing = fakeFetch(() => ok({ url: "https://example.com/a", contentType: "text/plain" }));
    await expect(extractUrl("https://example.com/a", { fetchImpl: missing.fetchImpl, parseHtml })).rejects.toThrow(
      /unreadable reply/,
    );
  });

  it("rejects an unexpected content type from the reply", async () => {
    const { fetchImpl } = fakeFetch(() => ok({ url: "https://example.com/a", contentType: "application/pdf", text: "x" }));
    await expect(extractUrl("https://example.com/a", { fetchImpl, parseHtml })).rejects.toThrow(/not text or a web page/);
  });

  it("validates the URL before any request", async () => {
    const { fetchImpl, calls } = fakeFetch(() => ok({}));
    for (const bad of ["", "   ", "not a url", "ftp://example.com/x", "javascript:alert(1)", "file:///etc/passwd", "example.com"]) {
      await expect(extractUrl(bad, { fetchImpl, parseHtml })).rejects.toThrow(ExtractError);
    }
    await expect(extractUrl("ftp://example.com/x", { fetchImpl, parseHtml })).rejects.toThrow(/Only http and https/);
    expect(calls).toHaveLength(0);
  });

  it("trims the URL it was given", async () => {
    const { fetchImpl, calls } = fakeFetch(() => ok({ url: "https://example.com/a", contentType: "text/plain", text: "x" }));
    await extractUrl("  https://example.com/a \n", { fetchImpl, parseHtml });
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ url: "https://example.com/a" });
  });
});

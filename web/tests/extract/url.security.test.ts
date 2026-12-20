import { describe, expect, it } from "vitest";
import { extractUrl } from "../../src/extract/url";
import { ExtractError } from "../../src/extract/types";
import { parseHtml } from "./parse";

const MB = 1024 * 1024;

function streamed(chunks: number, size: number) {
  const state = { pulled: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (state.pulled >= chunks) return controller.close();
      state.pulled += 1;
      controller.enqueue(new Uint8Array(size).fill(0x61));
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { state, response: new Response(body, { status: 200 }) };
}

describe("extractUrl hardening", () => {
  it("never follows a redirect from the fetch route", async () => {
    let seen: RequestInit | undefined;
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      seen = init;
      return new Response(JSON.stringify({ url: "https://e.com", contentType: "text/plain", text: "Some prose here. ".repeat(20) }));
    }) as typeof fetch;
    await extractUrl("https://e.com/a", { fetchImpl, parseHtml });
    expect(seen?.redirect).toBe("error");
  });

  it("stops reading a reply past 6 MB and says so without echoing it", async () => {
    const { state, response } = streamed(64, MB);
    const err = await extractUrl("https://e.com/a", { fetchImpl: (async () => response) as typeof fetch, parseHtml }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect((err as Error).message).toMatch(/too large/i);
    expect((err as Error).message).not.toMatch(/aaaa/);
    expect(state.pulled).toBeLessThan(10);
    expect(state.cancelled).toBe(true);
  });

  it("reads a normal reply delivered in small chunks", async () => {
    const text = JSON.stringify({ url: "https://e.com/a", contentType: "text/plain", text: "A line of prose, repeated. ".repeat(20) });
    const bytes = new TextEncoder().encode(text);
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.length; i += 11) c.enqueue(bytes.slice(i, i + 11));
        c.close();
      },
    });
    const doc = await extractUrl("https://e.com/a", { fetchImpl: (async () => new Response(body)) as typeof fetch, parseHtml });
    expect(doc.text).toContain("A line of prose");
  });

  it("limits an error body read as well", async () => {
    const { state, response } = streamed(64, MB);
    const bad = new Response(response.body, { status: 502 });
    const err = await extractUrl("https://e.com/a", { fetchImpl: (async () => bad) as typeof fetch, parseHtml }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect(state.pulled).toBeLessThan(10);
  });
});

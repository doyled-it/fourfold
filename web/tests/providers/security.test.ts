import { describe, expect, it } from "vitest";
import { createAsk } from "../../src/providers/ask";
import { createAnthropicAsk } from "../../src/providers/anthropic";
import { checkKey } from "../../src/providers/keycheck";
import { createOpenAIChatAsk } from "../../src/providers/openaiChat";
import { createRelayAsk } from "../../src/providers/relay";
import { ProviderError } from "../../src/providers/errors";
import type { ProviderId } from "../../src/providers/types";
import { answers, anthropicOk, chatOk, fakeFetch, jsonRes, KEY, rejection } from "./fakeFetch";

const IDS = [1];
const GOOD = answers(IDS);
const enc = new TextEncoder();

/** A response that streams `chunks` of `size` bytes, counting how many were pulled. */
function streamed(chunks: number, size: number, status = 200) {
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
  return { state, response: new Response(body, { status }) };
}

describe("redirects are never followed", () => {
  for (const provider of ["anthropic", "openrouter", "gemini", "openai"] as ProviderId[]) {
    it(`${provider} sends redirect: error`, async () => {
      const reply = provider === "anthropic" ? anthropicOk(GOOD) : chatOk(JSON.stringify(GOOD));
      const { fetchImpl, calls } = fakeFetch([reply]);
      await createAsk({ provider, key: KEY, model: "m", fetchImpl })("p", IDS);
      expect(calls[0]!.redirect).toBe("error");
    });
  }
  it("the relay call sends redirect: error", async () => {
    const { fetchImpl, calls } = fakeFetch([chatOk(JSON.stringify(GOOD))]);
    await createAsk({ provider: "openai", key: KEY, model: "m", relay: true, fetchImpl })("p", IDS);
    expect(calls[0]!.redirect).toBe("error");
  });
  it("the json_object fallback call and the key check send it too", async () => {
    const f = fakeFetch([jsonRes(400, { error: { message: "bad response_format" } }), chatOk(JSON.stringify(GOOD))]);
    await createAsk({ provider: "openai", key: KEY, model: "m", fetchImpl: f.fetchImpl })("p", IDS);
    expect(f.calls.map((c) => c.redirect)).toEqual(["error", "error"]);
    const g = fakeFetch([anthropicOk(answers([0], { quote: "ok" }))]);
    await checkKey({ provider: "anthropic", key: KEY, model: "m", fetchImpl: g.fetchImpl });
    expect(g.calls[0]!.redirect).toBe("error");
  });
  it("a refused redirect (TypeError) is a network error", async () => {
    const { fetchImpl } = fakeFetch([{ throws: new TypeError("Failed to fetch: redirect mode is error") }]);
    const err = await rejection(createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("p", IDS));
    expect(err.kind).toBe("network");
  });
});

describe("response body budget", () => {
  const MB = 1024 * 1024;

  it("accepts a body under 8 MB read in many chunks", async () => {
    const reply = JSON.stringify(chatOk(JSON.stringify(GOOD)).body);
    const pieces = reply.match(/[\s\S]{1,7}/g) ?? [];
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const piece of pieces) c.enqueue(enc.encode(piece));
        c.close();
      },
    });
    const { fetchImpl } = fakeFetch([{ response: new Response(body, { status: 200 }) }]);
    expect(await createAsk({ provider: "openrouter", key: KEY, model: "m", fetchImpl })("p", IDS)).toEqual(GOOD);
  });

  it("stops reading and fails with a plain message past 8 MB", async () => {
    const { state, response } = streamed(64, MB);
    const { fetchImpl } = fakeFetch([{ response }]);
    const err = await rejection(createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("p", IDS));
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.kind).toBe("server");
    expect(err.message).toMatch(/8 MB/);
    expect(err.message).not.toMatch(/aaaa/);
    expect(state.pulled).toBeLessThan(12);
    expect(state.cancelled).toBe(true);
  });

  it("applies to error statuses too, with no body echo", async () => {
    const { response } = streamed(20, MB, 500);
    const { fetchImpl } = fakeFetch([{ response }]);
    const err = await rejection(createAsk({ provider: "openai", key: KEY, model: "m", fetchImpl })("p", IDS));
    expect(err.kind).toBe("server");
    expect(err.message).not.toMatch(/aaaa/);
  });

  it("refuses early when content-length is already over the budget", async () => {
    const response = new Response("{}", { status: 200, headers: { "content-length": String(9 * MB) } });
    const { fetchImpl } = fakeFetch([{ response }]);
    const err = await rejection(createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("p", IDS));
    expect(err.kind).toBe("server");
  });

  it("falls back to text() when the response has no body stream", async () => {
    const fake = {
      status: 200,
      ok: true,
      body: null,
      headers: new Headers(),
      text: async () => JSON.stringify(anthropicOk(GOOD).body),
    } as unknown as Response;
    const { fetchImpl } = fakeFetch([{ response: fake }]);
    expect(await createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("p", IDS)).toEqual(GOOD);
  });
});

describe("relayUrl is a same-origin path", () => {
  const bad = [
    "//evil.example/x",
    "https://evil.example/relay",
    "http://evil.example/relay",
    "/\\evil.example",
    "\\\\evil.example",
    "/api\\relay",
    "javascript:alert(1)",
    "data:text/plain,hi",
    "evil.example/relay",
    "api/relay/openai",
    "",
    " /api/relay/openai",
    "/api/relay/openai\n",
    "/a b",
    "///",
  ];
  const f = fakeFetch([chatOk(JSON.stringify(GOOD))]);

  for (const relayUrl of bad) {
    it(`rejects ${JSON.stringify(relayUrl)}`, async () => {
      expect(() => createRelayAsk({ key: KEY, model: "m", relayUrl, fetchImpl: f.fetchImpl })).toThrowError(ProviderError);
      expect(() => createAsk({ provider: "openai", key: KEY, model: "m", relay: true, relayUrl, fetchImpl: f.fetchImpl })).toThrowError(
        expect.objectContaining({ kind: "bad_request" }),
      );
      const result = await checkKey({ provider: "openai", key: KEY, model: "m", relay: true, relayUrl, fetchImpl: f.fetchImpl });
      expect(result).toMatchObject({ ok: false, kind: "bad_request" });
      expect(JSON.stringify(result)).not.toContain(KEY);
    });
  }
  it("never calls fetch for a rejected URL", () => {
    expect(f.calls).toHaveLength(0);
  });
  it("accepts ordinary same-origin paths", () => {
    for (const relayUrl of ["/api/relay/openai", "/r", "/a/b?x=1"]) {
      expect(() => createRelayAsk({ key: KEY, model: "m", relayUrl, fetchImpl: f.fetchImpl })).not.toThrow();
    }
  });
});

describe("chat client base URL and endpoint are limited", () => {
  const make = (over: { baseUrl?: string; endpoint?: string }) =>
    createOpenAIChatAsk({ baseUrl: "https://openrouter.ai/api/v1", headers: { Authorization: `Bearer ${KEY}` }, model: "m", ...over });

  it("accepts the known provider hosts and same-origin paths", () => {
    for (const baseUrl of [
      "https://openrouter.ai/api/v1",
      "https://generativelanguage.googleapis.com/v1beta/openai",
      "https://api.openai.com/v1",
      "https://api.anthropic.com/v1",
      "/api/relay/openai",
    ]) {
      expect(() => make({ baseUrl })).not.toThrow();
    }
    expect(() => make({ endpoint: "/api/relay/openai" })).not.toThrow();
  });

  const evil = [
    "https://evil.example/v1",
    "http://api.openai.com/v1",
    "https://api.openai.com.evil.example/v1",
    "https://evil.example/https://api.openai.com/v1",
    "https://user:pw@api.openai.com/v1",
    "https://api.openai.com:8443/v1",
    "https://API.OPENAI.COM.evil.example/",
    "http://localhost:11434/v1",
    "//evil.example/v1",
    "/\\evil.example",
    "ftp://api.openai.com/v1",
    "file:///etc/passwd",
    "api.openai.com/v1",
  ];
  for (const value of evil) {
    it(`rejects baseUrl ${JSON.stringify(value)}`, () => {
      expect(() => make({ baseUrl: value })).toThrowError(expect.objectContaining({ kind: "bad_request" }));
    });
    it(`rejects endpoint ${JSON.stringify(value)}`, () => {
      expect(() => make({ endpoint: value })).toThrowError(expect.objectContaining({ kind: "bad_request" }));
    });
  }
  it("the error message never contains the key", () => {
    try {
      make({ baseUrl: `https://evil.example/${KEY}` });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain(KEY);
    }
  });
});

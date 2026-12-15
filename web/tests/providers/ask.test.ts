import { describe, expect, it } from "vitest";
import { createAsk } from "../../src/providers/ask";
import { ProviderError } from "../../src/providers/errors";
import { answers, anthropicOk, chatOk, fakeFetch, jsonRes, KEY, rejection } from "./fakeFetch";

const IDS = [1, 2];
const text = (r: unknown) => chatOk(JSON.stringify(r));

describe("createAsk dispatch", () => {
  it("anthropic goes to the Messages API", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(answers(IDS))]);
    await createAsk({ provider: "anthropic", key: KEY, model: "claude-sonnet-5-5", fetchImpl })("p", IDS);
    expect(calls[0]!.url).toBe("https://api.anthropic.com/v1/messages");
  });

  it("openrouter goes to OpenRouter with a bearer key and no extra headers", async () => {
    const { fetchImpl, calls } = fakeFetch([text(answers(IDS))]);
    await createAsk({ provider: "openrouter", key: KEY, model: "m", fetchImpl })("p", IDS);
    expect(calls[0]!.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(calls[0]!.headers["authorization"]).toBe(`Bearer ${KEY}`);
    expect(calls[0]!.headers["x-title"]).toBeUndefined();
  });

  it("gemini uses the OpenAI-compatible endpoint with a bearer key", async () => {
    const { fetchImpl, calls } = fakeFetch([text(answers(IDS))]);
    await createAsk({ provider: "gemini", key: KEY, model: "gemini-2.5-flash", fetchImpl })("p", IDS);
    expect(calls[0]!.url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(calls[0]!.headers["authorization"]).toBe(`Bearer ${KEY}`);
    expect(calls[0]!.url).not.toContain(KEY);
  });

  it("openai goes direct by default", async () => {
    const { fetchImpl, calls } = fakeFetch([text(answers(IDS))]);
    await createAsk({ provider: "openai", key: KEY, model: "gpt-4.1-mini", fetchImpl })("p", IDS);
    expect(calls[0]!.url).toBe("https://api.openai.com/v1/chat/completions");
  });

  it("openai with relay posts to the relay URL with the key in Authorization", async () => {
    const { fetchImpl, calls } = fakeFetch([text(answers(IDS))]);
    await createAsk({ provider: "openai", key: KEY, model: "gpt-4.1-mini", relay: true, fetchImpl })("p", IDS);
    expect(calls[0]!.url).toBe("/api/relay/openai");
    expect(calls[0]!.headers["authorization"]).toBe(`Bearer ${KEY}`);
    expect(calls[0]!.bodyText).not.toContain(KEY);
    expect(calls[0]!.body.model).toBe("gpt-4.1-mini");
  });

  it("relay honours a custom relayUrl", async () => {
    const { fetchImpl, calls } = fakeFetch([text(answers(IDS))]);
    await createAsk({ provider: "openai", key: KEY, model: "m", relay: true, relayUrl: "/r", fetchImpl })("p", IDS);
    expect(calls[0]!.url).toBe("/r");
  });

  it("refuses relay for other providers", () => {
    const { fetchImpl } = fakeFetch([text(answers(IDS))]);
    expect(() => createAsk({ provider: "anthropic", key: KEY, model: "m", relay: true, fetchImpl })).toThrow(ProviderError);
  });

  it("falls back to globalThis.fetch lazily when fetchImpl is not given", async () => {
    const original = globalThis.fetch;
    const { fetchImpl, calls } = fakeFetch([anthropicOk(answers(IDS))]);
    globalThis.fetch = fetchImpl;
    try {
      await createAsk({ provider: "anthropic", key: KEY, model: "m" })("p", IDS);
    } finally {
      globalThis.fetch = original;
    }
    expect(calls).toHaveLength(1);
  });
});

describe("createAsk retry", () => {
  it("retries once with a rejection note after an invalid reply, then succeeds", async () => {
    const bad = answers([1]); // missing id 2
    const { fetchImpl, calls } = fakeFetch([text(bad), text(answers(IDS))]);
    const reply = await createAsk({ provider: "openrouter", key: KEY, model: "m", fetchImpl })("ORIGINAL", IDS);
    expect(reply).toEqual(answers(IDS));
    expect(calls).toHaveLength(2);
    const second: string = calls[1]!.body.messages[0].content;
    expect(second.startsWith("ORIGINAL\n\nYour previous reply was rejected: ")).toBe(true);
    expect(second).toContain("missing ids [2]");
    expect(second.endsWith("\nReply again with only valid JSON that matches the schema.")).toBe(true);
  });

  it("retries after unparseable JSON", async () => {
    const { fetchImpl, calls } = fakeFetch([chatOk("not json"), text(answers(IDS))]);
    await createAsk({ provider: "openrouter", key: KEY, model: "m", fetchImpl })("P", IDS);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.body.messages[0].content).toContain("rejected");
  });

  it("throws reply_invalid after the second bad reply and does not retry again", async () => {
    const { fetchImpl, calls } = fakeFetch([text(answers([1])), text(answers([2]))]);
    const err = await rejection(createAsk({ provider: "openrouter", key: KEY, model: "m", fetchImpl })("P", IDS));
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.kind).toBe("reply_invalid");
    expect(calls).toHaveLength(2);
  });

  it("works for Anthropic tool replies too", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk({ nope: true }), anthropicOk(answers(IDS))]);
    await createAsk({ provider: "anthropic", key: KEY, model: "m", fetchImpl })("ORIG", IDS);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.body.messages[0].content[0].text).toContain("Your previous reply was rejected");
  });

  it("redacts a key-shaped value inside the rejection reason", async () => {
    const leaky = { answers: [{ id: 1, basis: KEY, quote: "q", answer: "agree" }] };
    const { fetchImpl, calls } = fakeFetch([text(leaky), text(answers(IDS))]);
    await createAsk({ provider: "openrouter", key: KEY, model: "m", fetchImpl })("P", IDS);
    expect(calls[1]!.bodyText).not.toContain(KEY);
  });

  it("does not retry an HTTP error", async () => {
    const { fetchImpl, calls } = fakeFetch([jsonRes(500, "x")]);
    const err = await rejection(createAsk({ provider: "openrouter", key: KEY, model: "m", fetchImpl })("P", IDS));
    expect(err.kind).toBe("server");
    expect(calls).toHaveLength(1);
  });
});

describe("createAsk abort", () => {
  it("rejects with kind aborted if already aborted, without calling fetch", async () => {
    const { fetchImpl, calls } = fakeFetch([text(answers(IDS))]);
    const ctl = new AbortController();
    ctl.abort();
    const err = await rejection(createAsk({ provider: "openrouter", key: KEY, model: "m", fetchImpl })("P", IDS, ctl.signal));
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.kind).toBe("aborted");
    expect(calls).toHaveLength(0);
  });

  it("maps an abort during the request to aborted and skips the retry", async () => {
    const ctl = new AbortController();
    const { fetchImpl, calls } = fakeFetch([
      (call) => {
        ctl.abort();
        return { throws: new DOMException("aborted", "AbortError") };
      },
    ]);
    const err = await rejection(createAsk({ provider: "anthropic", key: KEY, model: "m", fetchImpl })("P", IDS, ctl.signal));
    expect(err.kind).toBe("aborted");
    expect(calls).toHaveLength(1);
  });

  it("does not retry when aborted between a bad reply and the retry", async () => {
    const ctl = new AbortController();
    const { fetchImpl, calls } = fakeFetch([
      () => {
        ctl.abort();
        return text(answers([1]));
      },
    ]);
    const err = await rejection(createAsk({ provider: "openrouter", key: KEY, model: "m", fetchImpl })("P", IDS, ctl.signal));
    expect(err.kind).toBe("aborted");
    expect(calls).toHaveLength(1);
  });
});

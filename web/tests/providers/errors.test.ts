import { describe, expect, it } from "vitest";
import { createAnthropicAsk } from "../../src/providers/anthropic";
import { ProviderError } from "../../src/providers/errors";
import { createOpenAIChatAsk } from "../../src/providers/openaiChat";
import { fakeFetch, jsonRes, KEY, rejection } from "./fakeFetch";

async function kindFor(step: Parameters<typeof fakeFetch>[0][number]) {
  const { fetchImpl } = fakeFetch([step]);
  const err = await createOpenAIChatAsk({
    baseUrl: "https://openrouter.ai/api/v1",
    headers: { Authorization: `Bearer ${KEY}` },
    model: "m",
    fetchImpl,
  })("p", [0]).catch((e) => e);
  expect(err).toBeInstanceOf(ProviderError);
  return err as ProviderError;
}

describe("ProviderError", () => {
  it("carries a kind and name", () => {
    const e = new ProviderError("network", "x");
    expect(e.kind).toBe("network");
    expect(e.name).toBe("ProviderError");
    expect(e).toBeInstanceOf(Error);
  });
});

describe("status to kind", () => {
  it("maps 401 and 403 to invalid_key", async () => {
    expect((await kindFor(jsonRes(401, { error: { message: "nope" } }))).kind).toBe("invalid_key");
    expect((await kindFor(jsonRes(403, "forbidden"))).kind).toBe("invalid_key");
  });
  it("maps 429 to rate_limited", async () => {
    expect((await kindFor(jsonRes(429, { error: { message: "slow down" } }))).kind).toBe("rate_limited");
  });
  it("maps 5xx to server", async () => {
    expect((await kindFor(jsonRes(500, "oops"))).kind).toBe("server");
    expect((await kindFor(jsonRes(503, "busy"))).kind).toBe("server");
  });
  it("maps other 4xx to bad_request with the redacted provider message", async () => {
    const e = await kindFor(jsonRes(404, { error: { message: `model missing for key ${KEY}` } }));
    expect(e.kind).toBe("bad_request");
    expect(e.message).toContain("model missing");
    expect(e.message).not.toContain(KEY);
  });
  it("maps a provider bad-key message on a 400 to invalid_key", async () => {
    expect((await kindFor(jsonRes(400, { error: { message: "Incorrect API key provided" } }))).kind).toBe("invalid_key");
  });
  it("truncates a huge provider body", async () => {
    const e = await kindFor(jsonRes(400, { error: { message: "z".repeat(5000) } }));
    expect(e.message.length).toBeLessThan(800);
  });
  it("maps a thrown TypeError to network with the CORS hint", async () => {
    const e = await kindFor({ throws: new TypeError("Failed to fetch") });
    expect(e.kind).toBe("network");
    expect(e.message).toBe(
      "network error, possibly blocked by the provider's CORS policy, not necessarily a bad key",
    );
  });
  it("maps a thrown error that echoes the key to a redacted network error", async () => {
    const e = await kindFor({ throws: new Error(`boom ${KEY}`) });
    expect(e.kind).toBe("network");
    expect(e.message).not.toContain(KEY);
    expect(JSON.stringify({ m: e.message, c: String(e.cause ?? "") })).not.toContain(KEY);
  });
  it("maps an abort to aborted", async () => {
    const e = await kindFor({ throws: new DOMException("The operation was aborted.", "AbortError") });
    expect(e.kind).toBe("aborted");
  });
  it("applies to Anthropic the same way", async () => {
    const { fetchImpl } = fakeFetch([jsonRes(429, { error: { message: "rate" } })]);
    const err = await rejection(createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("p", [0]));
    expect(err.kind).toBe("rate_limited");
  });
});

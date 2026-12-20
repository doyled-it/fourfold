import { describe, expect, it } from "vitest";
import { RELAY_ENABLED } from "../../src/providers/config";
import { checkKey } from "../../src/providers/keycheck";
import { answers, anthropicOk, chatOk, fakeFetch, jsonRes, KEY } from "./fakeFetch";

const ok = answers([0], { quote: "ok" });

describe("checkKey", () => {
  it("RELAY_ENABLED is a boolean defaulting to true", () => {
    expect(RELAY_ENABLED).toBe(true);
  });

  it("returns ok after one tiny call (anthropic)", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(ok)]);
    expect(await checkKey({ provider: "anthropic", key: KEY, model: "m", fetchImpl })).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body.max_tokens).toBeLessThanOrEqual(256);
    expect(calls[0]!.body.tools[0].input_schema.properties.answers.items.properties.id.enum).toEqual([0]);
  });

  it("returns ok after one tiny call (chat)", async () => {
    const { fetchImpl, calls } = fakeFetch([chatOk(JSON.stringify(ok))]);
    expect(await checkKey({ provider: "gemini", key: KEY, model: "m", fetchImpl })).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body.max_tokens).toBeLessThanOrEqual(256);
    expect(calls[0]!.body.messages[0].content).toContain('{"answers":[{"id":0,"basis":"stated","quote":"ok","answer":"agree"}]}');
  });

  it("reports an invalid key", async () => {
    const { fetchImpl } = fakeFetch([jsonRes(401, { error: { message: "bad" } })]);
    const r = await checkKey({ provider: "openrouter", key: KEY, model: "m", fetchImpl });
    expect(r).toMatchObject({ ok: false, kind: "invalid_key" });
    expect((r as { suggestRelay?: boolean }).suggestRelay).toBeFalsy();
  });

  it("reports a bad model as bad_request", async () => {
    const { fetchImpl } = fakeFetch([jsonRes(404, { error: { message: "no such model" } })]);
    expect(await checkKey({ provider: "openai", key: KEY, model: "zzz", fetchImpl })).toMatchObject({
      ok: false,
      kind: "bad_request",
    });
  });

  it("suggests the relay for an OpenAI network failure", async () => {
    const { fetchImpl, calls } = fakeFetch([{ throws: new TypeError("Failed to fetch") }]);
    const r = await checkKey({ provider: "openai", key: KEY, model: "m", fetchImpl });
    expect(r).toMatchObject({ ok: false, kind: "network", suggestRelay: true });
    expect(calls).toHaveLength(1); // never retries via the relay by itself
  });

  it("does not suggest the relay when it is already in use", async () => {
    const { fetchImpl } = fakeFetch([{ throws: new TypeError("Failed to fetch") }]);
    const r = await checkKey({ provider: "openai", key: KEY, model: "m", relay: true, fetchImpl });
    expect(r).toMatchObject({ ok: false, kind: "network" });
    expect((r as { suggestRelay?: boolean }).suggestRelay).toBeFalsy();
  });

  it("does not suggest the relay for other providers", async () => {
    const { fetchImpl } = fakeFetch([{ throws: new TypeError("Failed to fetch") }]);
    const r = await checkKey({ provider: "anthropic", key: KEY, model: "m", fetchImpl });
    expect(r).toMatchObject({ ok: false, kind: "network" });
    expect((r as { suggestRelay?: boolean }).suggestRelay).toBeFalsy();
  });

  it("rejects an empty key without a call", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(ok)]);
    expect(await checkKey({ provider: "anthropic", key: "  ", model: "m", fetchImpl })).toMatchObject({
      ok: false,
      kind: "invalid_key",
    });
    expect(calls).toHaveLength(0);
  });

  it("never puts the key in the message", async () => {
    const { fetchImpl } = fakeFetch([jsonRes(400, { error: { message: `weird ${KEY}` } })]);
    const r = await checkKey({ provider: "openrouter", key: KEY, model: "m", fetchImpl });
    expect(JSON.stringify(r)).not.toContain(KEY);
  });

  it("trims the key before sending it", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(ok)]);
    await checkKey({ provider: "anthropic", key: `  ${KEY}\n`, model: "m", fetchImpl });
    expect(calls[0]!.headers["x-api-key"]).toBe(KEY);
  });
});

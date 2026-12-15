/// <reference types="node" />
// Replay the response bodies recorded by the Python CLI (tests/cassettes/*.yaml, OpenAI-compatible
// servers) through the TypeScript chat client. Only the recorded responses are used; no network.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createAsk } from "../../src/providers/ask";
import { createOpenAIChatAsk } from "../../src/providers/openaiChat";
import { fakeFetch, KEY, rejection, type Step } from "./fakeFetch";

const DIR = new URL("../../../tests/cassettes/", import.meta.url);

/** The responses of one cassette, in order. The bodies are YAML double-quoted strings, which JSON can read. */
function load(name: string): Step[] {
  const text = readFileSync(new URL(`${name}.yaml`, DIR), "utf8");
  const steps: Step[] = [];
  for (const chunk of text.split("- request:").slice(1)) {
    const body = /^\s+string: (".*")\s*$/m.exec(chunk);
    const code = /^\s+code: (\d+)\s*$/m.exec(chunk);
    if (!body || !code) throw new Error(`cannot read cassette ${name}`);
    steps.push({ status: Number(code[1]), body: JSON.parse(JSON.parse(body[1] as string) as string) as unknown });
  }
  return steps;
}

const wire = (steps: Step[]) => {
  const f = fakeFetch(steps);
  const ask = createOpenAIChatAsk({
    baseUrl: "http://localhost:11434/v1",
    headers: { Authorization: "Bearer ollama" },
    model: "test-model",
    fetchImpl: f.fetchImpl,
  });
  return { f, ask };
};

describe("Python cassettes replayed through the TS chat path", () => {
  it("auth error becomes invalid_key and shows the provider message", async () => {
    const { ask } = wire(load("test_auth_error_becomes_backend_error_without_key"));
    const err = await rejection(ask("p", [1]));
    expect(err.kind).toBe("invalid_key");
    expect(err.message).toContain("Incorrect API key provided");
  });

  it("a validated json_schema reply is parsed", async () => {
    const { ask, f } = wire(load("test_json_schema_reply_is_validated"));
    expect(await ask("p", [1])).toEqual({ verdict: "agree" });
    expect(f.calls[0]!.body.response_format.type).toBe("json_schema");
  });

  it("json_schema rejection falls back to json_object", async () => {
    const { ask, f } = wire(load("test_json_schema_rejection_falls_back_to_json_object"));
    expect(await ask("p", [1])).toEqual({ verdict: "agree" });
    expect(f.calls.map((c) => c.body.response_format.type)).toEqual(["json_schema", "json_object"]);
  });

  it("prose content is a retryable reply error", async () => {
    const { ask } = wire(load("test_invalid_json_is_retried_once"));
    await expect(ask("p", [1])).rejects.toMatchObject({ name: "ReplyError" });
  });

  it("the retry sequence ends in reply_invalid when the second reply has the wrong shape", async () => {
    const f = fakeFetch(load("test_invalid_json_is_retried_once"));
    const ask = createAsk({ provider: "openrouter", key: KEY, model: "m", fetchImpl: f.fetchImpl });
    const err = await rejection(ask("ORIGINAL", [1]));
    expect(err.kind).toBe("reply_invalid");
    expect(f.calls).toHaveLength(2);
    expect(f.calls[1]!.body.messages[0].content).toContain("Your previous reply was rejected");
  });
});

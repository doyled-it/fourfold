// Request and response formats checked against fixtures copied from provider documentation.
import { describe, expect, it } from "vitest";
import { createAsk } from "../../src/providers/ask";
import { createAnthropicAsk } from "../../src/providers/anthropic";
import { checkKey } from "../../src/providers/keycheck";
import { createOpenAIChatAsk } from "../../src/providers/openaiChat";
import * as A from "./fixtures/anthropic";
import * as G from "./fixtures/gemini";
import * as O from "./fixtures/openai";
import * as R from "./fixtures/openrouter";
import { answers, fakeFetch, jsonRes, KEY, rejection, type Call } from "./fakeFetch";

const IDS = [2, 7];
const GOOD = answers(IDS);
const chatBody = (r: unknown) => JSON.stringify(r);

function onlyDocumented(actual: object, documented: readonly string[], required: readonly string[], where: string) {
  const keys = Object.keys(actual);
  const extra = keys.filter((k) => !documented.includes(k));
  const missing = required.filter((k) => !keys.includes(k));
  expect({ where, extra, missing }).toEqual({ where, extra: [], missing: [] });
}

/** Strict structured outputs need every property required and additionalProperties false, everywhere. */
function checkStrict(schema: any, path = "schema") {
  if (schema?.type === "object") {
    expect(schema.additionalProperties, path).toBe(false);
    expect([...Object.keys(schema.properties)].sort(), path).toEqual([...schema.required].sort());
    for (const [k, v] of Object.entries(schema.properties)) checkStrict(v, `${path}.${k}`);
  }
  if (schema?.type === "array") checkStrict(schema.items, `${path}[]`);
}

describe("Anthropic request matches the docs", () => {
  async function send(): Promise<Call> {
    const { fetchImpl, calls } = fakeFetch([jsonRes(200, A.toolUseResponse(GOOD))]);
    await createAnthropicAsk({ key: KEY, model: "claude-sonnet-5-5", fetchImpl })("p", IDS);
    return calls[0]!;
  }
  it("sends only documented body fields and all required ones", async () => {
    const c = await send();
    onlyDocumented(c.body, A.DOCUMENTED_BODY_KEYS, A.REQUIRED_BODY_KEYS, "body");
    onlyDocumented(c.body.tools[0], A.DOCUMENTED_TOOL_KEYS, ["name", "input_schema"], "tool");
    onlyDocumented(c.body.tool_choice, A.DOCUMENTED_TOOL_CHOICE_KEYS, ["type", "name"], "tool_choice");
    onlyDocumented(c.body.messages[0], A.DOCUMENTED_MESSAGE_KEYS, ["role", "content"], "message");
    onlyDocumented(c.body.messages[0].content[0], A.DOCUMENTED_TEXT_BLOCK_KEYS, ["type", "text"], "text block");
    expect(c.body.tool_choice.name).toBe(c.body.tools[0].name);
  });
  it("sends exactly the documented header names", async () => {
    const c = await send();
    expect(Object.keys(c.headers).sort()).toEqual([...A.DOCUMENTED_HEADERS].sort());
  });
});

describe("OpenAI-compatible request matches the docs", () => {
  const cases: [string, string, string, readonly string[], readonly string[], readonly string[]][] = [
    ["openai", "gpt-4.1-mini", "https://api.openai.com/v1/chat/completions", O.DOCUMENTED_BODY_KEYS, O.REQUIRED_BODY_KEYS, O.DOCUMENTED_HEADERS],
    ["openrouter", "anthropic/claude-sonnet-5-5", "https://openrouter.ai/api/v1/chat/completions", R.DOCUMENTED_BODY_KEYS, R.REQUIRED_BODY_KEYS, ["authorization", "content-type"]],
    ["gemini", "gemini-2.5-flash", "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", G.DOCUMENTED_BODY_KEYS, G.REQUIRED_BODY_KEYS, G.DOCUMENTED_HEADERS],
  ];
  for (const [provider, model, url, bodyKeys, required, headers] of cases) {
    it(`${provider}: documented fields and headers only`, async () => {
      const { fetchImpl, calls } = fakeFetch([jsonRes(200, O.chatSuccess(chatBody(GOOD)))]);
      await createAsk({ provider: provider as "openai", key: KEY, model, fetchImpl })("p", IDS);
      const c = calls[0]!;
      expect(c.url).toBe(url);
      onlyDocumented(c.body, bodyKeys, required, "body");
      onlyDocumented(c.body.messages[0], O.DOCUMENTED_MESSAGE_KEYS, ["role", "content"], "message");
      onlyDocumented(c.body.response_format, O.DOCUMENTED_RESPONSE_FORMAT_KEYS, ["type", "json_schema"], "response_format");
      onlyDocumented(c.body.response_format.json_schema, O.DOCUMENTED_JSON_SCHEMA_KEYS, ["name"], "json_schema");
      expect(c.body.response_format.json_schema.name).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
      expect(Object.keys(c.headers).sort()).toEqual([...headers].sort());
      checkStrict(c.body.response_format.json_schema.schema);
    });
  }

  it("json_object fallback sends response_format with only a type", async () => {
    const { fetchImpl, calls } = fakeFetch([jsonRes(400, O.schemaRefused), jsonRes(200, O.chatSuccess(chatBody(GOOD)))]);
    await createAsk({ provider: "openai", key: KEY, model: "m", fetchImpl })("p", IDS);
    expect(calls[1]!.body.response_format).toEqual({ type: "json_object" });
    onlyDocumented(calls[1]!.body, O.DOCUMENTED_BODY_KEYS, O.REQUIRED_BODY_KEYS, "fallback body");
  });

  it("OpenAI gets max_completion_tokens (max_tokens is deprecated there); the others get max_tokens", async () => {
    for (const [provider, field, other] of [
      ["openai", "max_completion_tokens", "max_tokens"],
      ["openrouter", "max_tokens", "max_completion_tokens"],
      ["gemini", "max_tokens", "max_completion_tokens"],
    ] as const) {
      const { fetchImpl, calls } = fakeFetch([jsonRes(200, O.chatSuccess(chatBody(answers([0]))))]);
      await createAsk({ provider, key: KEY, model: "m", fetchImpl, maxTokens: 99 })("p", [0]);
      expect(calls[0]!.body[field], provider).toBe(99);
      expect(other in calls[0]!.body, provider).toBe(false);
    }
  });

  it("OpenAI relay uses max_completion_tokens as well", async () => {
    const { fetchImpl, calls } = fakeFetch([jsonRes(200, O.chatSuccess(chatBody(answers([0]))))]);
    await createAsk({ provider: "openai", key: KEY, model: "m", relay: true, fetchImpl, maxTokens: 50 })("p", [0]);
    expect(calls[0]!.body.max_completion_tokens).toBe(50);
  });
});

describe("Anthropic responses", () => {
  const ask = (steps: Parameters<typeof fakeFetch>[0]) => {
    const f = fakeFetch(steps);
    return { ...f, run: () => createAnthropicAsk({ key: KEY, model: "m", fetchImpl: f.fetchImpl })("p", IDS) };
  };
  it("reads the tool_use block when text blocks come first", async () => {
    expect(await ask([jsonRes(200, A.mixedContentResponse(GOOD))]).run()).toEqual(GOOD);
  });
  it("treats stop_reason max_tokens as a truncated reply_invalid", async () => {
    const f = fakeFetch([jsonRes(200, A.maxTokensResponse)]);
    const err = await rejection(createAsk({ provider: "anthropic", key: KEY, model: "m", fetchImpl: f.fetchImpl })("p", IDS));
    expect(err.kind).toBe("reply_invalid");
    expect(err.message).toMatch(/cut off/i);
    expect(err.message).toMatch(/max_tokens/);
    expect(err.message).toMatch(/batch/i);
  });
  it("does not retry a truncated reply", async () => {
    const f = fakeFetch([jsonRes(200, A.maxTokensResponse), jsonRes(200, A.toolUseResponse(GOOD))]);
    await rejection(createAsk({ provider: "anthropic", key: KEY, model: "m", fetchImpl: f.fetchImpl })("p", IDS));
    expect(f.calls).toHaveLength(1);
  });
  it("treats stop_reason refusal as reply_invalid", async () => {
    const err = await rejection(ask([jsonRes(200, A.refusalResponse)]).run());
    expect(err.kind).toBe("reply_invalid");
    expect(err.message).toMatch(/refus/i);
  });
  it("retries a text-only reply once", async () => {
    const f = fakeFetch([jsonRes(200, A.textOnlyResponse), jsonRes(200, A.toolUseResponse(GOOD))]);
    expect(await createAsk({ provider: "anthropic", key: KEY, model: "m", fetchImpl: f.fetchImpl })("p", IDS)).toEqual(GOOD);
    expect(f.calls).toHaveLength(2);
  });
  it("maps every documented error code and reads the envelope message", async () => {
    const expected: Record<number, string> = {
      400: "bad_request", 401: "invalid_key", 402: "bad_request", 403: "invalid_key", 404: "bad_request",
      413: "bad_request", 429: "rate_limited", 500: "server", 504: "server", 529: "server",
    };
    for (const [status, type] of A.ERROR_CODES) {
      const err = await rejection(ask([jsonRes(status, A.errorEnvelope(type, `message for ${type}`))]).run());
      expect(err.kind, `${status} ${type}`).toBe(expected[status]);
      expect(err.message, type).toContain(`message for ${type}`);
      expect(err.status).toBe(status);
    }
  });
});

describe("OpenAI chat responses", () => {
  const wire = (steps: Parameters<typeof fakeFetch>[0]) => {
    const f = fakeFetch(steps);
    return createOpenAIChatAsk({ baseUrl: "https://api.openai.com/v1", headers: { Authorization: `Bearer ${KEY}` }, model: "m", fetchImpl: f.fetchImpl })("p", IDS);
  };
  it("parses a documented success body", async () => {
    expect(await wire([jsonRes(200, O.chatSuccess(chatBody(GOOD)))])).toEqual(GOOD);
  });
  it("reports content null with a refusal as reply_invalid, with the refusal text", async () => {
    const err = await rejection(wire([jsonRes(200, O.refusal)]));
    expect(err.kind).toBe("reply_invalid");
    expect(err.message).toMatch(/refus/i);
    expect(err.message).toContain("cannot assist");
  });
  it("reports finish_reason length as a truncated reply_invalid", async () => {
    const err = await rejection(wire([jsonRes(200, O.lengthTruncated)]));
    expect(err.kind).toBe("reply_invalid");
    expect(err.message).toMatch(/cut off/i);
    expect(err.message).toMatch(/length/);
  });
  it("reports content_filter as reply_invalid", async () => {
    const err = await rejection(wire([jsonRes(200, O.contentFilter)]));
    expect(err.kind).toBe("reply_invalid");
    expect(err.message).toMatch(/filter/i);
  });
  it("treats empty choices as a retryable reply error", async () => {
    await expect(wire([jsonRes(200, O.emptyChoices)])).rejects.toMatchObject({ name: "ReplyError" });
  });
  it("does not retry a length truncation through createAsk", async () => {
    const f = fakeFetch([jsonRes(200, O.lengthTruncated), jsonRes(200, O.chatSuccess(chatBody(GOOD)))]);
    const err = await rejection(createAsk({ provider: "openai", key: KEY, model: "m", fetchImpl: f.fetchImpl })("p", IDS));
    expect(err.kind).toBe("reply_invalid");
    expect(f.calls).toHaveLength(1);
  });
  it("reads the error envelope and masks the key echoed in it", async () => {
    const err = await rejection(wire([jsonRes(401, O.errorEnvelope(`Incorrect API key provided: ${KEY}`, "invalid_request_error", "invalid_api_key"))]));
    expect(err.kind).toBe("invalid_key");
    expect(err.message).toContain("Incorrect API key provided");
    expect(err.message).not.toContain(KEY);
  });
  it("maps the documented invalid key text on a 400 and a quota 429", async () => {
    expect((await rejection(wire([jsonRes(400, O.invalidKey)]))).kind).toBe("invalid_key");
    expect((await rejection(wire([jsonRes(429, O.rateLimited)]))).kind).toBe("rate_limited");
  });
  it("falls back on the documented schema refusal", async () => {
    const f = fakeFetch([jsonRes(400, O.schemaRefused), jsonRes(200, O.chatSuccess(chatBody(GOOD)))]);
    const ask = createOpenAIChatAsk({ baseUrl: "https://api.openai.com/v1", headers: { Authorization: `Bearer ${KEY}` }, model: "m", fetchImpl: f.fetchImpl });
    expect(await ask("p", IDS)).toEqual(GOOD);
  });
});

describe("OpenRouter responses", () => {
  const run = (steps: Parameters<typeof fakeFetch>[0], provider: "openrouter" | "gemini" = "openrouter") => {
    const f = fakeFetch(steps);
    return { f, p: createAsk({ provider, key: KEY, model: "m", fetchImpl: f.fetchImpl })("p", IDS) };
  };
  it("parses a success body", async () => {
    expect(await run([jsonRes(200, R.success(chatBody(GOOD)))]).p).toEqual(GOOD);
  });
  it("reads the {error:{code,message}} shape for a bad key", async () => {
    const err = await rejection(run([jsonRes(401, R.missingAuth)]).p);
    expect(err.kind).toBe("invalid_key");
    expect(err.message).toContain("Missing Authentication header");
  });
  it("maps 402 credits to bad_request and 429 to rate_limited", async () => {
    expect((await rejection(run([jsonRes(402, R.errorShape(402, "Insufficient credits"))]).p)).kind).toBe("bad_request");
    expect((await rejection(run([jsonRes(429, R.errorShape(429, "Rate limit exceeded"))]).p)).kind).toBe("rate_limited");
  });
  it("catches an error field on a 200 response and maps its code", async () => {
    const err = await rejection(run([jsonRes(200, R.topLevelErrorOn200)]).p);
    expect(err.kind).toBe("server");
    expect(err.message).toContain("Provider disconnected");
  });
  it("catches an error on choices[0] with finish_reason error", async () => {
    const err = await rejection(run([jsonRes(200, R.choiceErrorOn200)]).p);
    expect(err.kind).toBe("rate_limited");
    expect(err.message).toContain("Upstream rate limit");
  });
  it("does not retry an error found on a 200", async () => {
    const { f, p } = run([jsonRes(200, R.topLevelErrorOn200), jsonRes(200, R.success(chatBody(GOOD)))]);
    await rejection(p);
    expect(f.calls).toHaveLength(1);
  });
});

describe("Gemini responses", () => {
  const run = (steps: Parameters<typeof fakeFetch>[0]) => {
    const f = fakeFetch(steps);
    return createAsk({ provider: "gemini", key: KEY, model: "gemini-2.5-flash", fetchImpl: f.fetchImpl })("p", IDS);
  };
  it("parses a success body", async () => {
    expect(await run([jsonRes(200, G.success(chatBody(GOOD)))])).toEqual(GOOD);
  });
  it("reads the error array form: bad key and quota", async () => {
    const bad = await rejection(run([jsonRes(400, G.badKey)]));
    expect(bad.kind).toBe("invalid_key");
    expect(bad.message).toContain("API key not valid");
    expect((await rejection(run([jsonRes(429, G.quota)]))).kind).toBe("rate_limited");
  });
});

describe("keycheck over documented shapes", () => {
  it("passes with a documented Anthropic success", async () => {
    const f = fakeFetch([jsonRes(200, A.toolUseResponse(answers([0], { quote: "ok" })))]);
    expect(await checkKey({ provider: "anthropic", key: KEY, model: "m", fetchImpl: f.fetchImpl })).toEqual({ ok: true });
  });
  it("sends max_completion_tokens for an OpenAI check", async () => {
    const f = fakeFetch([jsonRes(200, O.chatSuccess(chatBody(answers([0], { quote: "ok" }))))]);
    await checkKey({ provider: "openai", key: KEY, model: "m", fetchImpl: f.fetchImpl });
    expect(f.calls[0]!.body.max_completion_tokens).toBeLessThanOrEqual(256);
  });
});

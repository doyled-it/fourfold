import { describe, expect, it } from "vitest";
import { ProviderError } from "../../src/providers/errors";
import { createOpenAIChatAsk } from "../../src/providers/openaiChat";
import { answers, chatOk, fakeFetch, jsonRes, KEY, rejection } from "./fakeFetch";

const IDS = [3, 5];
const base = (fetchImpl: typeof fetch) => ({
  baseUrl: "https://openrouter.ai/api/v1",
  headers: { Authorization: `Bearer ${KEY}` },
  model: "anthropic/claude-sonnet-5-5",
  fetchImpl,
});

describe("createOpenAIChatAsk", () => {
  it("posts chat completions with a strict json_schema", async () => {
    const { fetchImpl, calls } = fakeFetch([chatOk(JSON.stringify(answers(IDS)))]);
    const reply = await createOpenAIChatAsk(base(fetchImpl))("PROMPT", IDS);
    expect(reply).toEqual(answers(IDS));
    const call = calls[0]!;
    expect(call.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(call.headers["authorization"]).toBe(`Bearer ${KEY}`);
    expect(call.headers["content-type"]).toBe("application/json");
    expect(call.headers["x-title"]).toBeUndefined();
    expect(call.headers["http-referer"]).toBeUndefined();
    expect(call.body.model).toBe("anthropic/claude-sonnet-5-5");
    expect(call.body.messages).toEqual([{ role: "user", content: "PROMPT" }]);
    const rf = call.body.response_format;
    expect(rf.type).toBe("json_schema");
    expect(rf.json_schema.strict).toBe(true);
    expect(rf.json_schema.schema.properties.answers.items.properties.id.enum).toEqual(IDS);
    expect(call.bodyText).not.toContain(KEY);
    expect(call.url).not.toContain(KEY);
  });

  it("strips code fences before parsing", async () => {
    const fenced = "```json\n" + JSON.stringify(answers(IDS)) + "\n```";
    const { fetchImpl } = fakeFetch([chatOk(fenced)]);
    expect(await createOpenAIChatAsk(base(fetchImpl))("p", IDS)).toEqual(answers(IDS));
    const bare = "```\n" + JSON.stringify(answers(IDS)) + "\n```";
    const second = fakeFetch([chatOk(bare)]);
    expect(await createOpenAIChatAsk(base(second.fetchImpl))("p", IDS)).toEqual(answers(IDS));
  });

  it("falls back to json_object after a 400 about response_format, and remembers it", async () => {
    const { fetchImpl, calls } = fakeFetch([
      jsonRes(400, { error: { message: "response_format json_schema is not supported by this model" } }),
      chatOk(JSON.stringify(answers(IDS))),
      chatOk(JSON.stringify(answers(IDS))),
    ]);
    const ask = createOpenAIChatAsk(base(fetchImpl));
    await ask("p1", IDS);
    await ask("p2", IDS);
    expect(calls).toHaveLength(3);
    expect(calls[1]!.body.response_format).toEqual({ type: "json_object" });
    expect(calls[1]!.body.messages[0].content).toContain("p1");
    expect(calls[1]!.body.messages[0].content).toContain('"additionalProperties"');
    expect(calls[2]!.body.response_format).toEqual({ type: "json_object" });
    expect(calls[2]!.body.messages[0].content).toContain("p2");
  });

  it("falls back on a 422 too", async () => {
    const { fetchImpl, calls } = fakeFetch([
      jsonRes(422, { error: { message: "Unsupported response_format" } }),
      chatOk(JSON.stringify(answers(IDS))),
    ]);
    await createOpenAIChatAsk(base(fetchImpl))("p", IDS);
    expect(calls[1]!.body.response_format.type).toBe("json_object");
  });

  it("does not fall back on an unrelated 400", async () => {
    const { fetchImpl, calls } = fakeFetch([jsonRes(400, { error: { message: "model not found" } })]);
    const err = await rejection(createOpenAIChatAsk(base(fetchImpl))("p", IDS));
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.kind).toBe("bad_request");
    expect(err.message).toContain("model not found");
    expect(calls).toHaveLength(1);
  });

  it("reads Gemini's bad-key 400 as an invalid key, not a fallback", async () => {
    const { fetchImpl, calls } = fakeFetch([
      jsonRes(400, [{ error: { code: 400, message: "API key not valid. Please pass a valid API key." } }]),
    ]);
    const err = await rejection(createOpenAIChatAsk(base(fetchImpl))("p", IDS));
    expect(err.kind).toBe("invalid_key");
    expect(calls).toHaveLength(1);
  });

  it("raises a ReplyError for content that is not JSON", async () => {
    const { fetchImpl } = fakeFetch([chatOk("I cannot do that")]);
    await expect(createOpenAIChatAsk(base(fetchImpl))("p", IDS)).rejects.toMatchObject({ name: "ReplyError" });
  });

  it("raises a ReplyError when there are no choices", async () => {
    const { fetchImpl } = fakeFetch([jsonRes(200, { choices: [] })]);
    await expect(createOpenAIChatAsk(base(fetchImpl))("p", IDS)).rejects.toMatchObject({ name: "ReplyError" });
  });

  it("sends max_tokens only when asked", async () => {
    const a = fakeFetch([chatOk(JSON.stringify(answers([0])))]);
    await createOpenAIChatAsk(base(a.fetchImpl))("p", [0]);
    expect("max_tokens" in a.calls[0]!.body).toBe(false);
    const b = fakeFetch([chatOk(JSON.stringify(answers([0])))]);
    await createOpenAIChatAsk({ ...base(b.fetchImpl), maxTokens: 200 })("p", [0]);
    expect(b.calls[0]!.body.max_tokens).toBe(200);
  });

  it("uses an explicit endpoint instead of baseUrl when given", async () => {
    const { fetchImpl, calls } = fakeFetch([chatOk(JSON.stringify(answers([0])))]);
    await createOpenAIChatAsk({ ...base(fetchImpl), endpoint: "/api/relay/openai" })("p", [0]);
    expect(calls[0]!.url).toBe("/api/relay/openai");
  });
});

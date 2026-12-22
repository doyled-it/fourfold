import { describe, expect, it } from "vitest";
import { createAnthropicAsk } from "../../src/providers/anthropic";
import { ProviderError } from "../../src/providers/errors";
import { answers, anthropicOk, fakeFetch, jsonRes, KEY, rejection } from "./fakeFetch";

const IDS = [4, 9, 12];

describe("createAnthropicAsk", () => {
  it("sends the documented request", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(answers(IDS))]);
    const ask = createAnthropicAsk({ key: KEY, model: "claude-sonnet-5-5", fetchImpl });
    const reply = await ask("PROMPT TEXT", IDS);
    expect(reply).toEqual(answers(IDS));

    const call = calls[0]!;
    expect(call.url).toBe("https://api.anthropic.com/v1/messages");
    expect(call.method).toBe("POST");
    expect(call.headers["x-api-key"]).toBe(KEY);
    expect(call.headers["anthropic-version"]).toBe("2023-06-01");
    expect(call.headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(call.headers["content-type"]).toBe("application/json");

    expect(call.body.model).toBe("claude-sonnet-5-5");
    expect(call.body.max_tokens).toBe(8192);
    // The current Claude models answer a request that sets temperature with HTTP 400
    // ("`temperature` is deprecated for this model"), found in a live check on claude-haiku-5-5.
    expect("temperature" in call.body).toBe(false);
    expect(call.body.tool_choice).toEqual({ type: "tool", name: "answer" });
    expect(call.body.tools).toHaveLength(1);
    expect(call.body.tools[0].name).toBe("answer");
  });

  it("puts the prompt in one cached user text block", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(answers(IDS))]);
    await createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("PROMPT TEXT", IDS);
    const messages = calls[0]!.body.messages;
    expect(messages).toHaveLength(1);
    expect(messages[0].role).toBe("user");
    expect(messages[0].content).toEqual([
      { type: "text", text: "PROMPT TEXT", cache_control: { type: "ephemeral" } },
    ]);
  });

  it("builds a schema with exactly the given ids", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(answers(IDS))]);
    await createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("p", IDS);
    const schema = calls[0]!.body.tools[0].input_schema;
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(["answers"]);
    const item = schema.properties.answers.items;
    expect(item.additionalProperties).toBe(false);
    expect(item.properties.id.enum).toEqual(IDS);
    expect(item.properties.basis.enum).toEqual(["stated", "implied", "not_addressed"]);
    expect(item.properties.answer.enum).toEqual(["strongly_agree", "agree", "disagree", "strongly_disagree"]);
    expect(item.properties.quote.type).toBe("string");
    expect(item.required.sort()).toEqual(["answer", "basis", "id", "quote"]);
  });

  it("keeps the key out of the body and the URL", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(answers(IDS))]);
    await createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("p", IDS);
    expect(calls[0]!.bodyText).not.toContain(KEY);
    expect(calls[0]!.url).not.toContain(KEY);
  });

  it("honours a max token override", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(answers([0]))]);
    await createAnthropicAsk({ key: KEY, model: "m", fetchImpl, maxTokens: 200 })("p", [0]);
    expect(calls[0]!.body.max_tokens).toBe(200);
  });

  it("passes the abort signal to fetch", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(answers([0]))]);
    const ctl = new AbortController();
    await createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("p", [0], ctl.signal);
    expect(calls[0]!.signal).toBeDefined();
  });

  it("rejects with a ReplyError-like failure when there is no tool_use block", async () => {
    const { fetchImpl } = fakeFetch([jsonRes(200, { content: [{ type: "text", text: "sorry" }] })]);
    await expect(createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("p", [0])).rejects.toMatchObject({
      name: "ReplyError",
    });
  });

  it("maps an HTTP error and redacts a key echoed by the provider", async () => {
    const { fetchImpl } = fakeFetch([
      jsonRes(401, { type: "error", error: { type: "authentication_error", message: `invalid x-api-key ${KEY}` } }),
    ]);
    const err = await rejection(createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("p", [0]));
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.kind).toBe("invalid_key");
    expect(err.message).not.toContain(KEY);
    expect(String(err.cause ?? "")).not.toContain(KEY);
  });
});

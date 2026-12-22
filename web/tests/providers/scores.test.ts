import { describe, expect, it } from "vitest";
import { createAnthropicAsk } from "../../src/providers/anthropic";
import { createAsk } from "../../src/providers/ask";
import { createOpenAIChatAsk } from "../../src/providers/openaiChat";
import { scoresSchema } from "../../src/providers/schema";
import { anthropicOk, chatOk, fakeFetch, jsonRes, KEY, rejection } from "./fakeFetch";

const IDS = [0, 1, 2];
const scores = (ids: number[], score: number | null = 55) => ({ scores: ids.map((id) => ({ id, score })) });
const text = (r: unknown) => chatOk(JSON.stringify(r));

describe("scoresSchema", () => {
  it("allows exactly the given ids and a number or null score", () => {
    const schema = scoresSchema(IDS) as any;
    expect(schema.required).toEqual(["scores"]);
    expect(schema.additionalProperties).toBe(false);
    const item = schema.properties.scores.items;
    expect(item.properties.id).toEqual({ type: "integer", enum: IDS });
    expect(item.properties.score.type).toEqual(["number", "null"]);
    expect(item.required).toEqual(["id", "score"]);
    expect(item.additionalProperties).toBe(false);
  });

  it("has no minimum or maximum anywhere, which Anthropic rejects", () => {
    const text = JSON.stringify(scoresSchema(IDS));
    expect(text).not.toMatch(/minimum|maximum|exclusiveMinimum|exclusiveMaximum/);
  });
});

describe("Anthropic scores kind", () => {
  it("sends the scores schema on the same forced tool", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(scores(IDS))]);
    const reply = await createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("P", IDS, undefined, "scores");
    expect(reply).toEqual(scores(IDS));
    const body = calls[0]!.body;
    expect(body.tool_choice).toEqual({ type: "tool", name: "answer" });
    expect(body.tools[0].input_schema).toEqual(scoresSchema(IDS));
    expect(JSON.stringify(body.tools[0].input_schema)).not.toMatch(/minimum|maximum/);
  });

  it("keeps the answers schema when no kind is given", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk({ answers: [] })]);
    await createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("P", IDS);
    expect(calls[0]!.body.tools[0].input_schema.properties.answers).toBeDefined();
  });

  it("describes the tool without saying propositions", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(scores(IDS))]);
    await createAnthropicAsk({ key: KEY, model: "m", fetchImpl })("P", IDS, undefined, "scores");
    expect(calls[0]!.body.tools[0].description).not.toMatch(/proposition/i);
  });
});

describe("OpenAI-compatible scores kind", () => {
  const base = (fetchImpl: typeof fetch) => ({
    baseUrl: "https://openrouter.ai/api/v1",
    headers: { Authorization: `Bearer ${KEY}` },
    model: "m",
    fetchImpl,
  });

  it("names the json_schema scores and uses the scores schema", async () => {
    const { fetchImpl, calls } = fakeFetch([text(scores(IDS))]);
    const reply = await createOpenAIChatAsk(base(fetchImpl))("P", IDS, undefined, "scores");
    expect(reply).toEqual(scores(IDS));
    const rf = calls[0]!.body.response_format;
    expect(rf.type).toBe("json_schema");
    expect(rf.json_schema.name).toBe("scores");
    expect(rf.json_schema.strict).toBe(true);
    expect(rf.json_schema.schema).toEqual(scoresSchema(IDS));
  });

  it("keeps the answers name by default", async () => {
    const { fetchImpl, calls } = fakeFetch([text({ answers: [] })]);
    await createOpenAIChatAsk(base(fetchImpl))("P", IDS);
    expect(calls[0]!.body.response_format.json_schema.name).toBe("answers");
  });

  it("falls back to json_object with the scores schema in the prompt", async () => {
    const { fetchImpl, calls } = fakeFetch([
      jsonRes(400, { error: { message: "response_format json_schema is not supported" } }),
      text(scores(IDS)),
    ]);
    await createOpenAIChatAsk(base(fetchImpl))("P", IDS, undefined, "scores");
    expect(calls[1]!.body.response_format).toEqual({ type: "json_object" });
    expect(calls[1]!.body.messages[0].content).toContain('"scores"');
  });
});

describe("createAsk with kind scores", () => {
  const anthropic = (fetchImpl: typeof fetch) => createAsk({ provider: "anthropic", key: KEY, model: "m", fetchImpl });
  const openrouter = (fetchImpl: typeof fetch) => createAsk({ provider: "openrouter", key: KEY, model: "m", fetchImpl });

  it("passes the kind to the wire and returns a valid reply", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(scores(IDS, null))]);
    expect(await anthropic(fetchImpl)("P", IDS, undefined, "scores")).toEqual(scores(IDS, null));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body.tools[0].input_schema.properties.scores).toBeDefined();
  });

  it("retries once with a rejection note when a score is out of range", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(scores(IDS, 101)), anthropicOk(scores(IDS, 60))]);
    expect(await anthropic(fetchImpl)("P", IDS, undefined, "scores")).toEqual(scores(IDS, 60));
    expect(calls).toHaveLength(2);
    expect(calls[1]!.body.messages[0].content[0].text).toContain("Your previous reply was rejected");
    expect(calls[1]!.body.messages[0].content[0].text).toContain("score must be a number from 0 to 100");
  });

  it("retries on a missing id, a duplicate id and a null reply on the chat wire", async () => {
    for (const bad of [scores([0, 1]), { scores: [...scores(IDS).scores, { id: 0, score: 3 }] }, { scores: [{ id: 0, score: 1 }, { id: 1 }, { id: 2, score: 2 }] }]) {
      const { fetchImpl, calls } = fakeFetch([text(bad), text(scores(IDS))]);
      expect(await openrouter(fetchImpl)("P", IDS, undefined, "scores")).toEqual(scores(IDS));
      expect(calls).toHaveLength(2);
    }
  });

  it("throws reply_invalid after two bad replies", async () => {
    const { fetchImpl, calls } = fakeFetch([anthropicOk(scores(IDS, -5))]);
    const error = await rejection(anthropic(fetchImpl)("P", IDS, undefined, "scores"));
    expect(error).toMatchObject({ name: "ProviderError", kind: "reply_invalid" });
    expect(calls).toHaveLength(2);
  });

  it("does not accept an answers-shaped reply for scores, nor the reverse", async () => {
    const { fetchImpl } = fakeFetch([anthropicOk({ answers: [] })]);
    await expect(anthropic(fetchImpl)("P", IDS, undefined, "scores")).rejects.toMatchObject({ kind: "reply_invalid" });
    const other = fakeFetch([anthropicOk(scores(IDS))]);
    await expect(anthropic(other.fetchImpl)("P", IDS)).rejects.toMatchObject({ kind: "reply_invalid" });
  });

  it("never puts the key in a scores error", async () => {
    const echoed = { scores: [{ id: 0, score: `bad ${KEY}` }] };
    const { fetchImpl } = fakeFetch([anthropicOk(echoed)]);
    const error = await rejection(anthropic(fetchImpl)("P", IDS, undefined, "scores"));
    expect(String(error.message)).not.toContain(KEY);
    const down = fakeFetch([jsonRes(401, { error: { message: `invalid key ${KEY}` } })]);
    const e2 = await rejection(anthropic(down.fetchImpl)("P", IDS, undefined, "scores"));
    expect(String(e2.message)).not.toContain(KEY);
  });

  it("uses the scores kind through the relay too", async () => {
    const { fetchImpl, calls } = fakeFetch([text(scores(IDS))]);
    await createAsk({ provider: "openai", key: KEY, model: "m", relay: true, fetchImpl })("P", IDS, undefined, "scores");
    expect(calls[0]!.url).toBe("/api/relay/openai");
    expect(calls[0]!.body.response_format.json_schema.name).toBe("scores");
  });
});

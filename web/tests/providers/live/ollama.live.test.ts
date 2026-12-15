// Live check against a local Ollama server. No key, no cost, nothing secret is sent or recorded.
// Run with `npm run test:live` (see vitest.live.config.ts). Skips itself unless FOURFOLD_LIVE=1,
// the server answers quickly, and the model tag is installed.
//
// Environment overrides: OLLAMA_URL (default http://localhost:11434), OLLAMA_MODEL
// (default qwen4:35b-a3b), LIVE_BATCH (default 3: a 12-proposition batch
// took over 5 minutes on the reference machine and hit the 300 s fetch header timeout; try 12 with LIVE_BATCH=12).
import { beforeAll, describe, expect, it } from "vitest";
import { data, answerIds } from "../../../src/scoring/data";
import { buildPrompt, scaleLines } from "../../../src/scoring/prompt";
import { validateReply } from "../../../src/scoring/run";
import { createOpenAIChatAsk } from "../../../src/providers/openaiChat";
import { createAsk } from "../../../src/providers/ask";

const ROOT = (process.env["OLLAMA_URL"] ?? "http://localhost:11434").replace(/\/+$/, "");
const MODEL = process.env["OLLAMA_MODEL"] ?? "qwen4:35b-a3b";
const BATCH = Number(process.env["LIVE_BATCH"] ?? 3);
const LIVE = process.env["FOURFOLD_LIVE"] === "1";

const DOCUMENT = `Markets work best when government stays out of the way. Taxes should be low and simple,
and people should keep what they earn. At the same time, I believe a decent society looks after
those who fall on hard times, so a basic safety net is worth paying for. Families and
communities matter more than any government programme, and tradition is a guide worth respecting.
I am wary of foreign entanglements and think our country should look after its own first,
though I welcome people who come to work hard and contribute.`;

let available = false;

beforeAll(async () => {
  if (!LIVE) return;
  try {
    const res = await fetch(`${ROOT}/api/tags`, { signal: AbortSignal.timeout(3000) });
    const tags = (await res.json()) as { models?: { name: string }[] };
    available = (tags.models ?? []).some((m) => m.name === MODEL);
  } catch {
    available = false;
  }
  if (!available) console.log(`ollama: ${MODEL} not reachable at ${ROOT}, skipping`);
});

describe.skipIf(!LIVE)("ollama live", () => {
  it(`asks one ${BATCH}-proposition Political Compass batch and gets a valid reply`, async (ctx) => {
    if (!available) return ctx.skip();
    const compass = data.tests["compass"];
    if (!compass) throw new Error("compass test missing");
    const batch = compass.propositions.slice(0, BATCH).map((p): [number, string] => [p.id, p.text]);
    const ids = batch.map(([id]) => id);
    const prompt = buildPrompt(DOCUMENT, compass.name, scaleLines(answerIds), batch);

    // The raw chat client, then the same call through the retry wrapper's contract.
    const ask = createOpenAIChatAsk({
      baseUrl: `${ROOT}/v1`,
      headers: { Authorization: "Bearer ollama" },
      model: MODEL,
    });
    const started = Date.now();
    const reply = await ask(prompt, ids);
    const seconds = (Date.now() - started) / 1000;
    const items = validateReply(reply, ids);
    console.log(`ollama live: ${MODEL}, ${ids.length} propositions, ${seconds.toFixed(1)}s`);
    console.log(
      "ollama live reply:",
      items.map((i) => `${i.id}:${i.basis}:${i.answer}`).join(" "),
    );
    expect(items).toHaveLength(ids.length);
  });

  it("createAsk-compatible: the reply passes the same validation the scorer applies", async (ctx) => {
    if (!available) return ctx.skip();
    // createAsk has fixed provider bases, so route its OpenAI client at Ollama through fetch.
    const realFetch = globalThis.fetch;
    const redirect = ((input: RequestInfo | URL, init?: RequestInit) =>
      realFetch(String(input).replace("https://api.openai.com", ROOT), init)) as typeof fetch;
    const compass = data.tests["compass"];
    if (!compass) throw new Error("compass test missing");
    const batch = compass.propositions.slice(0, 3).map((p): [number, string] => [p.id, p.text]);
    const ids = batch.map(([id]) => id);
    const ask = createAsk({ provider: "openai", key: "ollama", model: MODEL, fetchImpl: redirect });
    const reply = await ask(buildPrompt(DOCUMENT, compass.name, scaleLines(answerIds), batch), ids);
    expect(validateReply(reply, ids)).toHaveLength(3);
  });
});

import { ReplyError, type Ask } from "../scoring/run";
import { errorFromResponse, saysKeyInvalid } from "./errors";
import { postJson, type PostResult } from "./http";
import { batchSchema } from "./schema";

export interface OpenAIChatOptions {
  baseUrl: string;
  headers: Record<string, string>;
  model: string;
  fetchImpl?: typeof fetch | undefined;
  /** Sent as max_tokens when set. Left out otherwise. */
  maxTokens?: number | undefined;
  /** Full URL to POST to, instead of `${baseUrl}/chat/completions`. */
  endpoint?: string | undefined;
  /** Extra secrets to mask in errors. Header credentials are always masked. */
  secrets?: readonly string[] | undefined;
}

const FORMAT_PROBLEM = /response_format|json_schema|schema/i;

function headerSecrets(headers: Record<string, string>): string[] {
  const out: string[] = [];
  for (const value of Object.values(headers)) {
    const v = value.replace(/^Bearer\s+/i, "").trim();
    if (v !== "") out.push(v);
  }
  return out;
}

/** Strip a Markdown code fence and parse JSON. */
export function parseJsonContent(content: string): unknown {
  const fence = /^\s*```[a-zA-Z]*\s*\n?([\s\S]*?)\n?\s*```\s*$/.exec(content);
  const body = fence ? (fence[1] as string) : content;
  try {
    return JSON.parse(body.trim());
  } catch {
    throw new ReplyError("the reply was not valid JSON");
  }
}

function contentOf(parsed: unknown): string {
  const message = (parsed as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message;
  const content = message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((p) => (typeof (p as { text?: unknown })?.text === "string" ? (p as { text: string }).text : "")).join("");
  }
  throw new ReplyError("the reply had no message content");
}

/**
 * Chat completions client (OpenRouter, Gemini's OpenAI-compatible endpoint, OpenAI).
 * Asks for a strict json_schema first. If the endpoint refuses response_format,
 * it switches to json_object for every later call from this client.
 */
export function createOpenAIChatAsk(opts: OpenAIChatOptions): Ask {
  const url = opts.endpoint ?? `${opts.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const secrets = [...headerSecrets(opts.headers), ...(opts.secrets ?? [])];
  let jsonObjectOnly = false;

  const call = (content: string, responseFormat: unknown, signal: AbortSignal | undefined): Promise<PostResult> =>
    postJson({
      url,
      headers: opts.headers,
      body: {
        model: opts.model,
        messages: [{ role: "user", content }],
        response_format: responseFormat,
        ...(opts.maxTokens !== undefined ? { max_tokens: opts.maxTokens } : {}),
      },
      signal,
      fetchImpl: opts.fetchImpl,
    });

  return async (prompt, ids, signal) => {
    const schema = batchSchema(ids);
    let response: PostResult | undefined;
    if (!jsonObjectOnly) {
      response = await call(
        prompt,
        { type: "json_schema", json_schema: { name: "answers", schema, strict: true } },
        signal,
      );
      if (
        !response.ok &&
        (response.status === 400 || response.status === 422) &&
        !saysKeyInvalid(response.text) &&
        FORMAT_PROBLEM.test(response.text)
      ) {
        jsonObjectOnly = true;
        response = undefined;
      }
    }
    if (response === undefined) {
      response = await call(
        `${prompt}\n\nReply with only a JSON object matching this JSON schema:\n${JSON.stringify(schema)}`,
        { type: "json_object" },
        signal,
      );
    }
    if (!response.ok) throw errorFromResponse(response.status, response.text, secrets);
    let parsed: unknown;
    try {
      parsed = JSON.parse(response.text);
    } catch {
      throw new ReplyError("the provider reply was not JSON");
    }
    return parseJsonContent(contentOf(parsed));
  };
}

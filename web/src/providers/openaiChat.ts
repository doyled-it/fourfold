import { ReplyError, type Ask } from "../scoring/run";
import { assertAllowedUrl } from "./endpoints";
import { errorFromResponse, ProviderError, saysKeyInvalid } from "./errors";
import { postJson, type PostResult } from "./http";
import { safeDetail } from "./redact";
import { batchSchema, scoresSchema } from "./schema";

export interface OpenAIChatOptions {
  baseUrl: string;
  headers: Record<string, string>;
  model: string;
  fetchImpl?: typeof fetch | undefined;
  /** Output cap, sent when set and left out otherwise. */
  maxTokens?: number | undefined;
  /** The field that carries it. OpenAI deprecated max_tokens for max_completion_tokens. Default max_tokens. */
  maxTokensField?: "max_tokens" | "max_completion_tokens" | undefined;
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

interface Choice {
  message?: { content?: unknown; refusal?: unknown };
  finish_reason?: unknown;
  error?: unknown;
}

/** An `error` object found inside a 200 response (OpenRouter documents both places). */
function embeddedError(value: unknown, secrets: readonly string[]): ProviderError | null {
  if (value === null || value === undefined) return null;
  const e = (typeof value === "object" ? value : { message: String(value) }) as { code?: unknown; message?: unknown };
  const code = typeof e.code === "number" ? e.code : Number(e.code);
  const status = Number.isInteger(code) && code >= 400 && code <= 599 ? code : 502;
  const body = JSON.stringify({ error: { code: status, message: typeof e.message === "string" ? e.message : "provider error" } });
  return errorFromResponse(status, body, secrets);
}

const truncated = (finish: string): ProviderError =>
  new ProviderError(
    "reply_invalid",
    `the model reply was cut off at its output limit (finish_reason ${finish}); try a smaller batch size or a model with a higher output limit`,
  );

/** The reply text of a chat completion, or the error that explains why there is none. */
function contentOf(parsed: unknown, secrets: readonly string[]): string {
  const body = (parsed ?? {}) as { choices?: unknown; error?: unknown };
  const choice = Array.isArray(body.choices) ? (body.choices[0] as Choice | undefined) : undefined;
  const topError = embeddedError(body.error, secrets);
  if (topError !== null && choice === undefined) throw topError;
  if (choice === undefined) throw new ReplyError("the reply had no choices");
  const choiceError = embeddedError(choice.error, secrets);
  if (choiceError !== null) throw choiceError;
  const finish = typeof choice.finish_reason === "string" ? choice.finish_reason : "";
  if (finish === "length") throw truncated(finish);
  const refusal = choice.message?.refusal;
  if (typeof refusal === "string" && refusal !== "") {
    throw new ProviderError("reply_invalid", `the model refused to answer: ${safeDetail(refusal, secrets, 200)}`);
  }
  if (finish === "content_filter") {
    throw new ProviderError("reply_invalid", "the model reply was removed by the provider's content filter");
  }
  const content = choice.message?.content;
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
  const base = assertAllowedUrl(opts.baseUrl, "the base address");
  const url =
    opts.endpoint !== undefined
      ? assertAllowedUrl(opts.endpoint, "the endpoint")
      : `${base.replace(/\/+$/, "")}/chat/completions`;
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
        ...(opts.maxTokens !== undefined ? { [opts.maxTokensField ?? "max_tokens"]: opts.maxTokens } : {}),
      },
      signal,
      fetchImpl: opts.fetchImpl,
    });

  return async (prompt, ids, signal, kind = "answers") => {
    const schema = kind === "scores" ? scoresSchema(ids) : batchSchema(ids);
    let response: PostResult | undefined;
    if (!jsonObjectOnly) {
      response = await call(
        prompt,
        { type: "json_schema", json_schema: { name: kind, schema, strict: true } },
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
    return parseJsonContent(contentOf(parsed, secrets));
  };
}

/**
 * OpenAI relay. This passes the visitor's key through without storing it: the
 * Authorization header goes to api.openai.com for one request and nowhere
 * else. Nothing here logs, caches or persists headers, bodies or errors, so
 * there is deliberately no console call in this file.
 */
import {
  checkRateLimit,
  forbiddenOrigin,
  isSameOrigin,
  jsonError,
  readCapped,
  methodNotAllowed,
  readBodyText,
} from "./common.ts";
import type { Env } from "./env.ts";

const UPSTREAM = "https://api.openai.com/v1/chat/completions";
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const AUTH_PATTERN = /^Bearer sk-[\w-]{20,}$/;
const KEY_SHAPED = /sk-[\w*.-]{6,}/g;

const NO_STORE = { "cache-control": "no-store" };

function relayFailed(): Response {
  return jsonError(502, "relay_failed", "The request to OpenAI failed.", NO_STORE);
}

export async function handleRelay(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return methodNotAllowed();
  if (!isSameOrigin(request)) return forbiddenOrigin();
  if (env.RELAY_ENABLED !== "true") return jsonError(503, "disabled", "The OpenAI relay is turned off on this server.");
  const limited = await checkRateLimit(env.RELAY_LIMITER, request);
  if (limited) return limited;

  const authorization = request.headers.get("authorization");
  if (!authorization || !AUTH_PATTERN.test(authorization)) {
    return jsonError(400, "bad_authorization", "Send the OpenAI key as a Bearer token.");
  }
  if ((request.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase() !== "application/json") {
    return jsonError(415, "unsupported_content_type", "The body must be JSON.");
  }
  const body = await readBodyText(request, MAX_BODY_BYTES);
  if (!body.ok) {
    return body.reason === "too_large"
      ? jsonError(413, "request_too_large", "The request is larger than 4 MB. Use a shorter document.")
      : jsonError(400, "bad_body", "The body must be valid JSON.");
  }
  try {
    JSON.parse(body.text);
  } catch {
    return jsonError(400, "bad_body", "The body must be valid JSON.");
  }

  let upstream: Response;
  let text: string;
  try {
    upstream = await fetch(UPSTREAM, {
      method: "POST",
      redirect: "manual",
      headers: { authorization, "content-type": "application/json" },
      body: body.text,
    });
    const read = await readCapped(upstream.body, MAX_BODY_BYTES);
    if (!read) return relayFailed();
    text = new TextDecoder().decode(read.bytes);
  } catch {
    return relayFailed();
  }
  if (upstream.status < 200 || upstream.status > 599 || (upstream.status >= 300 && upstream.status < 400)) {
    return relayFailed();
  }
  try {
    JSON.parse(text);
  } catch {
    return relayFailed();
  }
  const headers: Record<string, string> = { "content-type": "application/json; charset=utf-8", ...NO_STORE };
  const retryAfter = upstream.headers.get("retry-after");
  if (retryAfter && /^\d{1,6}$/.test(retryAfter)) headers["retry-after"] = retryAfter;
  return new Response(text.replace(KEY_SHAPED, "[redacted]"), { status: upstream.status, headers });
}

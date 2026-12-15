import type { RateLimiter } from "./env.ts";

export function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

export function jsonError(
  status: number,
  error: string,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return jsonResponse(status, { error, message }, headers);
}

export function methodNotAllowed(): Response {
  return jsonError(405, "method_not_allowed", "Use POST.", { allow: "POST" });
}

/**
 * Origin is spoofable by non-browser clients, so this only defends against
 * cross-site browser requests. The rate limit, the size caps and validateTarget
 * are the real abuse controls.
 *
 * Same-origin only: the Origin header must equal the request URL origin, and
 * Sec-Fetch-Site, when a browser sends it, must say same-origin.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return false;
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin";
}

export function forbiddenOrigin(): Response {
  return jsonError(403, "forbidden_origin", "This endpoint only accepts requests from the fourfold page itself.");
}

export function clientKey(request: Request): string {
  return request.headers.get("cf-connecting-ip") || "unknown";
}

/** Returns an error response when the caller is over the limit, otherwise null. */
export async function checkRateLimit(
  limiter: RateLimiter | undefined,
  request: Request,
): Promise<Response | null> {
  if (!limiter) return jsonError(503, "not_configured", "This feature is not configured on the server.");
  const { success } = await limiter.limit({ key: clientKey(request) });
  if (success) return null;
  return jsonError(429, "rate_limited", "Too many requests. Wait a minute and try again.", {
    "retry-after": "60",
  });
}

export type BodyResult =
  | { ok: true; text: string }
  | { ok: false; reason: "too_large" | "invalid" };

/**
 * Read a stream fully, giving up (and cancelling it) as soon as it passes `max`
 * bytes. Never holds more than max plus nothing: an over-cap chunk is dropped.
 */
export async function readCapped(
  body: ReadableStream<Uint8Array> | null,
  max: number,
): Promise<{ bytes: Uint8Array; total: number } | null> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (body) {
    const reader = body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.length > max) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
      total += value.length;
    }
  }
  return { bytes: concat(chunks, total), total };
}

/** Read a request body as UTF-8 text, giving up as soon as it passes `max` bytes. */
export async function readBodyText(request: Request, max: number): Promise<BodyResult> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return { ok: false, reason: "too_large" };
  const read = await readCapped(request.body, max);
  if (!read) return { ok: false, reason: "too_large" };
  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(read.bytes) };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}

export function concat(chunks: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

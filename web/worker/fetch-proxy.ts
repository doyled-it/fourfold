import {
  checkRateLimit,
  concat,
  forbiddenOrigin,
  isSameOrigin,
  jsonError,
  jsonResponse,
  methodNotAllowed,
  readBodyText,
} from "./common.ts";
import type { Env } from "./env.ts";

const MAX_REQUEST_BYTES = 4 * 1024;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 10_000;
const USER_AGENT = "fourfold-fetch/1 (+https://fourfold.doyled-it.com)";
const ALLOWED_TYPES = new Set(["text/html", "text/plain", "text/markdown", "application/xhtml+xml"]);
const HTML_TYPES = new Set(["text/html", "application/xhtml+xml"]);
const BLOCKED_SUFFIXES = [".local", ".internal", ".localhost", ".lan", ".home", ".corp"];
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

class ProxyError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Returns the parsed URL when it is safe to fetch, otherwise null. Rules:
 * http or https, ports 80 and 443 only, no userinfo, and a public-looking DNS
 * name (no IP literal in any form, no localhost or internal suffix, a dot).
 * The WHATWG parser already rewrites decimal, hex and octal IPv4 forms to
 * dotted quads; the last-label check also covers forms it leaves alone.
 */
export function validateTarget(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.port !== "" && url.port !== "80" && url.port !== "443") return null;

  let host = url.hostname.toLowerCase();
  if (host.startsWith("[") || host.includes(":")) return null;
  if (host.endsWith(".")) host = host.slice(0, -1);
  if (!host.includes(".")) return null;
  const labels = host.split(".");
  if (labels.some((l) => l === "")) return null;
  if (/^(0x[0-9a-f]*|\d+)$/.test(labels[labels.length - 1]!)) return null;
  if (BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) return null;
  return url;
}

function mediaType(header: string | null): string {
  return (header ?? "").split(";")[0]!.trim().toLowerCase();
}

function pickCharset(header: string | null, type: string, bytes: Uint8Array): string {
  const fromHeader = /charset\s*=\s*"?([^";\s]+)/i.exec(header ?? "");
  if (fromHeader) return fromHeader[1]!;
  if (HTML_TYPES.has(type)) {
    const head = new TextDecoder("windows-1252").decode(bytes.subarray(0, 2048));
    const meta = /<meta\s[^>]*?charset\s*=\s*["']?([\w.:-]+)/i.exec(head);
    if (meta) return meta[1]!;
  }
  return "utf-8";
}

function decode(bytes: Uint8Array, label: string): string {
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

async function readCapped(res: Response): Promise<{ bytes: Uint8Array; total: number }> {
  const tooLarge = () =>
    new ProxyError(413, "response_too_large", "That page is larger than 2 MB. Upload the file instead.");
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    await res.body?.cancel().catch(() => {});
    throw tooLarge();
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (res.body) {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.length > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(value);
      total += value.length;
    }
  }
  return { bytes: concat(chunks, total), total };
}

async function fetchPage(target: URL, signal: AbortSignal) {
  let current = target;
  let res: Response;
  for (let hop = 0; ; hop++) {
    res = await fetch(current.href, {
      method: "GET",
      redirect: "manual",
      signal,
      headers: { "user-agent": USER_AGENT, accept: "text/html,text/plain,text/markdown,application/xhtml+xml" },
    });
    if (!REDIRECT_STATUSES.has(res.status)) break;
    await res.body?.cancel().catch(() => {});
    if (hop >= MAX_REDIRECTS) {
      throw new ProxyError(502, "too_many_redirects", "That address redirects too many times.");
    }
    const location = res.headers.get("location");
    if (!location) throw new ProxyError(502, "upstream_error", "The page sent a redirect with no destination.");
    let next: URL | null = null;
    try {
      next = validateTarget(new URL(location, current).href);
    } catch {
      next = null;
    }
    if (!next) throw new ProxyError(400, "blocked_redirect", "That page redirects to an address that cannot be fetched.");
    current = next;
  }

  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new ProxyError(502, "upstream_error", `The page returned status ${res.status}.`);
  }
  const contentTypeHeader = res.headers.get("content-type");
  const type = mediaType(contentTypeHeader);
  if (!ALLOWED_TYPES.has(type)) {
    await res.body?.cancel().catch(() => {});
    throw new ProxyError(
      415,
      "unsupported_content_type",
      "Only text and HTML pages work here. Upload the file instead (PDF, DOCX, text or Markdown).",
    );
  }
  const { bytes, total } = await readCapped(res);
  const text = decode(bytes, pickCharset(contentTypeHeader, type, bytes));
  return { url: current.href, contentType: type, text, truncated: false, bytes: total };
}

export async function handleFetch(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return methodNotAllowed();
  if (env.PROXY_ENABLED !== "true") return jsonError(503, "disabled", "Fetching a URL is turned off on this server.");
  const limited = await checkRateLimit(env.FETCH_LIMITER, request);
  if (limited) return limited;
  if (!isSameOrigin(request)) return forbiddenOrigin();

  const body = await readBodyText(request, MAX_REQUEST_BYTES);
  if (!body.ok) {
    return body.reason === "too_large"
      ? jsonError(413, "request_too_large", "The request is too large.")
      : jsonError(400, "bad_request", "The request body must be JSON.");
  }
  let rawUrl: unknown;
  try {
    rawUrl = (JSON.parse(body.text) as { url?: unknown } | null)?.url;
  } catch {
    return jsonError(400, "bad_request", "The request body must be JSON.");
  }
  if (typeof rawUrl !== "string") return jsonError(400, "bad_request", "Send JSON like {\"url\": \"https://...\"}.");
  const target = validateTarget(rawUrl);
  if (!target) {
    return jsonError(400, "blocked_url", "That address cannot be fetched. Use a public http or https page.");
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);
  try {
    return jsonResponse(200, await fetchPage(target, controller.signal));
  } catch (err) {
    if (timedOut) return jsonError(504, "timeout", "The page took longer than 10 seconds to respond.");
    if (err instanceof ProxyError) return jsonError(err.status, err.code, err.message);
    return jsonError(502, "fetch_failed", "Could not fetch that page.");
  } finally {
    clearTimeout(timer);
  }
}

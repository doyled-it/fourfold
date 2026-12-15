import { ProviderError } from "./errors";

// A request that carries a key may only go to a known provider host or to this site.
const PROVIDER_HOSTS: ReadonlySet<string> = new Set([
  "api.anthropic.com",
  "openrouter.ai",
  "generativelanguage.googleapis.com",
  "api.openai.com",
]);

const PATH = /^\/(?![/\\])[^\\\s\u0000-\u001f\u007f]*$/;

function refuse(what: string): ProviderError {
  // The value is never echoed: it could contain a key.
  return new ProviderError("bad_request", `${what} is not allowed: use a path on this site or a known provider address`);
}

/** True for a path that stays on this origin: one leading slash, no backslash, no scheme, no spaces. */
export function isSameOriginPath(value: unknown): value is string {
  if (typeof value !== "string" || !PATH.test(value)) return false;
  try {
    const probe = new URL(value, "https://same-origin.invalid");
    return probe.origin === "https://same-origin.invalid";
  } catch {
    return false;
  }
}

export function assertSameOriginPath(value: unknown, what: string): string {
  if (!isSameOriginPath(value)) throw refuse(what);
  return value;
}

/** A same-origin path, or an https address on one of the four provider hosts (no port, no credentials). */
export function assertAllowedUrl(value: unknown, what: string): string {
  if (isSameOriginPath(value)) return value;
  if (typeof value !== "string" || !/^https:\/\/[^\\\s\u0000-\u001f\u007f]+$/.test(value)) throw refuse(what);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw refuse(what);
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.port !== "" || !PROVIDER_HOSTS.has(url.hostname)) {
    throw refuse(what);
  }
  return value;
}

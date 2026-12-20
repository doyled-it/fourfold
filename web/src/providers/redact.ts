// Mask API keys in any text that leaves this module. Mirrors redact and
// truncate in fourfold/backends/base.py.
const KEY_SHAPE = /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{8,}|\bAIza[A-Za-z0-9_-]{8,}/g;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const MAX_DETAIL = 500;

/** Replace every known secret, and anything shaped like an API key, with [REDACTED]. */
export function redact(text: string, secrets: readonly (string | null | undefined)[] = []): string {
  const known = secrets
    .filter((s): s is string => typeof s === "string" && s.trim() !== "")
    .map((s) => s.trim())
    .sort((a, b) => b.length - a.length);
  let out = text;
  for (const secret of known) out = out.split(secret).join("[REDACTED]");
  return out.replace(BEARER, "Bearer [REDACTED]").replace(KEY_SHAPE, "[REDACTED]");
}

export function truncate(text: string, limit: number = MAX_DETAIL): string {
  const t = text.trim();
  return t.length <= limit ? t : `${t.slice(0, limit)}...[truncated]`;
}

/** Redact then truncate: the form every provider error detail takes. */
export function safeDetail(text: string, secrets: readonly (string | null | undefined)[] = [], limit = MAX_DETAIL): string {
  return truncate(redact(text, secrets), limit);
}

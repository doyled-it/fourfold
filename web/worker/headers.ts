/**
 * Content-Security-Policy for the page and every Worker response. If the UI
 * needs another origin or directive, change it here and the tests that pin it.
 */
export const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; " +
  "img-src 'self' data: blob:; font-src 'self'; worker-src 'self' blob:; " +
  "connect-src 'self' https://api.anthropic.com https://openrouter.ai " +
  "https://generativelanguage.googleapis.com https://api.openai.com; " +
  "base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'";

/** Copy a response (headers of fetched responses can be immutable) and add the security headers. */
export function applySecurityHeaders(response: Response, isApi: boolean): Response {
  const out = new Response(response.body, response);
  out.headers.set("Content-Security-Policy", CSP);
  out.headers.set("Referrer-Policy", "no-referrer");
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  out.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (isApi) out.headers.set("Cache-Control", "no-store");
  return out;
}

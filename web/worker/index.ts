import { jsonError } from "./common.ts";
import type { Env } from "./env.ts";
import { handleFetch } from "./fetch-proxy.ts";
import { applySecurityHeaders } from "./headers.ts";
import { handleRelay } from "./relay.ts";

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === "/api/fetch") return handleFetch(request, env);
  if (pathname === "/api/relay/openai") return handleRelay(request, env);
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return jsonError(404, "not_found", "No such endpoint.");
  }
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    const isApi = pathname === "/api" || pathname.startsWith("/api/");
    let response: Response;
    try {
      response = await route(request, env);
    } catch {
      // Never log or echo the cause: it could carry a visitor's key.
      response = jsonError(500, "internal_error", "Something went wrong.");
    }
    return applySecurityHeaders(response, isApi);
  },
};

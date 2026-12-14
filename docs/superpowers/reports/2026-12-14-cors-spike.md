# CORS spike: can the browser call provider APIs directly?

Date: 2026-12-14. Branch: spike/cors-check. All calls used obviously fake keys. No real keys or environment variables were touched.

## Method

1. `curl -X OPTIONS` preflights with `Origin: http://localhost:8765`, `Access-Control-Request-Method: POST`, and each provider's request headers.
2. A real browser (Chromium via the agentic-playwright MCP) loaded a blank page from `python3 -m http.server 8765` and ran `fetch()` POSTs from that page with fake keys.
3. `curl -X POST` with the same Origin, to see whether the actual (non-preflight) response carries CORS headers.

The design spec referenced in the task (docs/superpowers/specs/2026-12-14-fourfold-design.md) is not present in this checkout, so the work follows the task brief only.

## Results

| Provider | Endpoint | Preflight | Browser fetch (fake key) | Verdict |
|---|---|---|---|---|
| OpenAI | /v1/chat/completions | 200, allow-origin echoes the origin, allow-headers includes authorization | TypeError: Failed to fetch. Console: no ACAO header on the actual response | Direct is unproven; error responses are unreadable. See notes |
| OpenAI | /v1/responses | 200, allow-origin `*` | TypeError: Failed to fetch (same cause) | Same as above |
| Anthropic | /v1/messages, no opt-in header | 400, no allow-origin | TypeError: Failed to fetch, preflight blocked | Blocked |
| Anthropic | /v1/messages, with `anthropic-dangerous-direct-browser-access: true` | 200, allow-origin `*`, allow-headers lists the header | 401 readable: `{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}` | Direct with header |
| OpenRouter | /api/v1/chat/completions | 204, allow-origin `*`, allow-headers includes Authorization | 401 readable: `{"error":{"message":"Missing Authentication header","code":401}}` | Direct |
| Gemini | v1beta/models/{m}:generateContent | 200, allow-origin echoes origin, allow-headers echoes x-goog-api-key | 400 readable: "API key not valid. Please pass a valid API key." | Direct (x-goog-api-key header) |
| Gemini | v1beta/openai/chat/completions (OpenAI-compatible, exists) | 200, allow-origin echoes origin | 400 readable: "Please pass a valid API key" | Direct |

## Evidence

Preflight excerpts (headers trimmed to the CORS ones):

```
OpenAI chat   : 200 access-control-allow-origin: http://localhost:8765
                access-control-allow-headers: authorization,content-type
                access-control-allow-methods: GET, OPTIONS, POST
OpenAI resp.  : 200 access-control-allow-origin: *
Anthropic     : (no header)  400, no access-control-allow-origin
                (with header) 200 access-control-allow-origin: *
                access-control-allow-headers: x-api-key,content-type,anthropic-version,anthropic-dangerous-direct-browser-access
OpenRouter    : 204 access-control-allow-origin: *  (long allow-headers list incl. Authorization, Content-Type, HTTP-Referer, X-Title)
Gemini native : 200 access-control-allow-origin: http://localhost:8765
Gemini compat : 200 access-control-allow-origin: http://localhost:8765
```

Actual POST response from OpenAI with a bad key (curl, Origin set): `401` with only `access-control-expose-headers`, and no `access-control-allow-origin`. OpenRouter's POST 401 does carry `access-control-allow-origin: *`.

Browser console (relevant lines):

```
Access to fetch at 'https://api.openai.com/v1/chat/completions' from origin 'http://localhost:8765' has been blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present on the requested resource.
Access to fetch at 'https://api.openai.com/v1/responses' ... No 'Access-Control-Allow-Origin' header is present on the requested resource.
Access to fetch at 'https://api.anthropic.com/v1/messages' ... Response to preflight request doesn't pass access control check: No 'Access-Control-Allow-Origin' header is present on the requested resource.
Failed to load resource: the server responded with a status of 401 () @ https://api.anthropic.com/v1/messages     (header sent: readable)
Failed to load resource: the server responded with a status of 401 () @ https://openrouter.ai/api/v1/chat/completions
Failed to load resource: the server responded with a status of 400 () @ .../models/gemini-2.0-flash:generateContent
Failed to load resource: the server responded with a status of 400 () @ .../v1beta/openai/chat/completions
```

## Notes and weak points

- OpenAI is the surprise. The preflight passes, but the actual POST error response has no `Access-Control-Allow-Origin`, so the browser discards it. With a fake key the page cannot tell a bad key from a network failure. I could not test a real key, so I cannot confirm that a 200 response carries the header. Public experience (the official SDK has a browser opt-in mode) suggests success responses do work, but this spike did not prove it. Treat OpenAI as "probably direct, bad-key errors invisible" until someone runs one real-key call.
- The same limit applies to every "readable 401/400" above: these prove CORS headers are present on error responses and on preflight. They do not prove streaming (SSE) responses or 200 responses carry the same headers. Real-key success was not tested for any provider.
- Anthropic's preflight allows the origin only when the request announces the opt-in header. Without it, the browser cannot even send the call. The header is the provider's own opt-in for browser use, and its name warns that keys in a browser are exposed to the page's scripts. That is the BYOK trade-off in any case.
- OpenRouter answered "Missing Authentication header" for the fake `sk-or-invalid` key (curl gave the same). The malformed key was probably treated as absent. This does not affect CORS but means error text for bad keys may be misleading.
- Allow-origin values are either `*` or an echo of the requesting origin, so deployed origins should work the same as localhost. Only localhost:8765 was tested.
- Test used one Chromium build. Firefox and Safari were not run.

## Key prefix detection

Prefixes come from the providers' documented and commonly seen key formats. I did not re-fetch the docs in this spike, so confidence reflects that.

| Prefix | Provider | Confidence | Collisions and notes |
|---|---|---|---|
| `sk-ant-` (e.g. `sk-ant-api03-`) | Anthropic | High | Also starts with `sk-`; test it before the OpenAI rule |
| `sk-or-v1-` (use `sk-or-`) | OpenRouter | High | Also starts with `sk-`; test before the OpenAI rule |
| `sk-proj-`, `sk-svcacct-`, `sk-admin-` | OpenAI | High | Current OpenAI key forms |
| `sk-` (anything else) | OpenAI | Medium | Legacy OpenAI keys. Other OpenAI-compatible vendors also use `sk-`, so it is a guess |
| `AIza` | Google (Gemini) | High | Google API keys in general, not Gemini only, but the right choice for this app |
| anything else | unknown | n/a | Ask the user to pick a provider |

Order of rules: `sk-ant-`, then `sk-or-`, then `sk-proj-`/`sk-svcacct-`/`sk-admin-`, then `AIza`, then bare `sk-`. Detection should only pre-select the provider; the user can override it, and a failed test call should be the final check.

## Recommendation for web-single

Call providers directly from the browser for Anthropic (send `anthropic-dangerous-direct-browser-access: true`), OpenRouter, and Gemini (native header `x-goog-api-key`, or the OpenAI-compatible endpoint). Treat OpenAI as direct with a relay fallback: ship a one-call key check on first use, and if the check fails with a TypeError rather than a status code, route that provider through the Worker relay and tell the user why. Before building, run one real-key call per provider (including a streaming call) to confirm success responses carry CORS headers. Show "network error, possibly CORS" separately from "invalid key", because OpenAI's bad-key errors are unreadable from the page.

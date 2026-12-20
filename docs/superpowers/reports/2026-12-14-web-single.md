# web-single: design, plan and gate evidence

Issue: doyled-it/fourfold#15. Lead: web epic lead (level 2). Status: design proposed, gate D open.

## Design

Layout (all new files under `web/`; the Python package is untouched):

- `web/src/scoring/`: TypeScript port of `fourfold/scoring` (core formula, aggregate with range and flags, prompt, quote check, anonymise, seeded shuffle). It imports `fourfold/data/fourfold-data.json` and `golden.json` directly by relative path, so the data file is used unchanged.
- `web/src/providers/`: key prefix detection (spike order: `sk-ant-`, `sk-or-`, `sk-proj-`/`sk-svcacct-`/`sk-admin-`, `AIza`, bare `sk-`), and two wire clients. `anthropic-messages` (header `anthropic-dangerous-direct-browser-access: true`, forced tool call for the JSON schema, `cache_control` on the document block) and `openai-chat` (OpenRouter, Gemini's OpenAI-compatible endpoint, OpenAI), `json_schema` response format with a `json_object` fallback as in the CLI backend. Both validate replies with the same checks as `batch_model` and retry once.
- `web/src/extract/`: browser extraction, lazily imported. Text and Markdown as is, HTML via Readability, PDF via pdf.js, DOCX via mammoth. URLs go through the Worker.
- `web/src/ui/`: no framework. Small `h()` helper, a state object, render functions. Icons from `lucide`. Tokens on `:root` from `assets/brand/palette.json`, light and dark.
- `web/worker/`: Cloudflare Worker that also serves the built static files (Workers Static Assets), so the page and API share one origin.
  - `POST /api/fetch`: http(s) only, no IP literals or private/internal hostnames, manual redirects (max 3, each re-validated), `text/html`, `text/plain`, `text/markdown` and `application/xhtml+xml` only, 2 MB streaming byte cap, 10 s timeout, same-origin only, rate limit per client IP.
  - `POST /api/relay/openai`: forwards one chat completion to `api.openai.com` with the caller's `Authorization` header. Fixed upstream path, body size cap, same-origin only, rate limited, never logs or stores headers or bodies, strips the key from any error text.
- Result file: the browser builds the CLI's `schema: 2` result object, so a download works with `fourfold plot`, and web-compare can load files.
- Plot: SVG compass in the palette quadrant colors, point plus range bars, faint per-run dots. A thin axis draws a dashed range and a hollow point. A `null` axis draws no point: if only one axis is null, a labelled band shows the other value; if both are null, the plot says "not enough evidence". SapplyValues is a second tab with the progressive strip. The Political Compass leads.

Provider rules:

- Direct from the browser: Anthropic, OpenRouter, Gemini. OpenAI is tried direct first with a one-call key check. If that fails with a network error (not a status), the page explains why and offers relay mode behind an explicit button. The key is never routed through the Worker without that click. Relay mode is labelled "passes your key through our server without storing it".
- Key kept in `localStorage` only after the visitor ticks "remember on this device"; otherwise memory only. "Forget my key" clears both. Keys are never put in URLs, logs or error text (the same masking as `redact` in the CLI).
- Network errors ("possibly CORS") and rejected keys are different messages.

Run flow: 3 runs by default (3 to 5), both tests, batch size 12, up to 3 calls in flight, progress, cancel, and a pre-run estimate of calls and input size. Over-long documents (per-model character limit table, default 200,000) are refused with a message to trim; summarize-then-score is not in web-1.

## Decisions for level 1

1. New dependencies. Browser: `pdfjs-dist`, `@mozilla/readability`, `mammoth`, `lucide` (all named in the design spec except lucide). Dev: `typescript`, `esbuild`, `vitest`, `wrangler`, `@cloudflare/workers-types`. Versions pinned, lockfile committed.
2. No real-key CORS call can be made by this epic. Recommendation: ship the in-app key check, and have the owner try each provider with their own key during the U review.
3. Relay needs an explicit click, not a silent fallback (privacy anti-goal).

## Challenges to the design (self-review by the proposer)

- A same-origin check is weak against curl, but the proxy is rate limited and holds no secrets; the only abuse is bandwidth, which the caps bound.
- A key in `localStorage` is readable by any script on the origin. The page ships no third-party scripts and a strict CSP (`script-src 'self'`) is part of the Worker headers.
- The web aggregate duplicates the Python one. The golden file pins scores and counts but not the range or flags, so the web tests also compare a recorded CLI result file (`web/tests/fixtures`) for range, spread and reasons.

## Plan (workers)

1. Scoring port with golden test (Sonnet, TDD). 2. Providers and key handling (Sonnet). 3. Worker proxy and relay (Sonnet). 4. Extraction, UI and plot (Sonnet, after 1 and 2). 5. Tooling, build and README section (Haiku). Reviews: Opus 4.8 high on 2 and 3, medium on the rest.

## Gate evidence

### Build state (2026-12-14)

All code is under `web/`. `cd web && npm test` 518 passed, 2 skipped (live Ollama file); `npm run typecheck` (browser and Worker projects) and `npm run build` pass. Initial JS is 28.6 KB gzipped; pdf.js, mammoth and Readability load lazily.

### Scoring parity (the hard requirement)

`web/tests/golden.test.ts` scores all 41 cases of `fourfold/data/golden.json` (loaded unchanged by relative import) within 1e-9, null only matching null, counts equal. `web/tests/aggregate.test.ts` replays judgements recorded from the Python aggregate (`tests/fixtures/make_aggregate_fixture.py`) and compares range, spread, evidence share, flags and reasons. The prompt is compared byte for byte with Python's `build_prompt`. Not portable: the shuffle (Python `random` cannot be reproduced; the web uses its own seeded PRNG and records the seed).

### Provider verification (no live keys, per the owner)

Tested against request and response shapes copied from each provider's documentation (fixtures with doc URL and date), against the CLI's recorded cassettes replayed through the TS path, and live against a local OpenAI-compatible server (Ollama, `npm run test:live`; a 3-proposition batch returned valid replies in 62 to 81 s). Not tested: live OpenAI, Anthropic, OpenRouter or Gemini calls, including CORS on success responses. The in-app "Check key" button shows a visitor a clear error if a provider changed. Relay is opt-in by click and one constant (`RELAY_ENABLED`) switches it off.

### S gate: screen checks (Playwright, local `wrangler dev --local`, screenshots inspected)

Screens in `docs/superpowers/reports/screens/web-single/`: desktop light and dark (empty, result, SapplyValues), phone (390 px) light and dark, a phone result after a full scoring run against a stubbed Anthropic endpoint (30 calls, opt-in header present, key absent from the DOM and from localStorage, model label `anthropic / claude-sonnet-5-5`). First pass found six defects (axis table clipped on desktop and hidden on phones, cramped provider row, "0 tokens" estimate, wrong theme toggle label, 9 px plot labels on phones, results far below inputs on phones); all fixed and rechecked. No horizontal scroll at 390 px. Thin axis (dashed range, hollow point) and null axis (no point, labelled strip, "not enough evidence") both inspected.


## Decisions taken by the lead (level 1 did not answer)

Level 1 stopped without answering the three questions, so the lead took its own recommendations: approved the dependency list above, the in-app key check with owner verification at U, and relay only after an explicit click. Gate D is therefore the lead's approval, to be confirmed by level 1 when it reads the report.

## Level 1 answer

Gate D approved by the owner on 2026-12-14. Dependencies approved as listed (pinned, lockfile committed). The real-key check and relay-on-click are not approved yet and the owner is being asked, so both are built as small, isolated modules (`providers/keycheck.ts`, `providers/relay.ts`) behind one config flag each, easy to change or remove. Push and PR are allowed once gates pass.

### R gate: independent reviews (Opus 4.8 via `claude -p`, prepared diff packages)

- Worker proxy and relay, high effort: 3 findings. Fixed in c1d390b: origin check now runs before the rate limiter (a rejected origin neither spends the limiter nor reveals config state); the relay reads the upstream body through a 4 MB capped stream. Accepted and documented: the same-origin check stops cross-site browsers only, since a scripted client can forge `Origin`; the per-IP rate limit, the 2 MB cap and `validateTarget` are the real abuse controls. SSRF forms (decimal, hex, octal, IPv4-mapped IPv6, trailing dot, redirects per hop) were checked clear. Residual: a public DNS name that resolves to a private address cannot be detected inside a Worker, whose egress is Cloudflare's network.
- Providers, key handling and URL fetch, high effort: 4 findings, all fixed in 244506d: `redirect: 'error'` on every key-bearing fetch (custom headers such as `x-api-key` survive a cross-origin redirect); response bodies read with a byte budget; the `RELAY_ENABLED` comment now records the owner's approval of relay on click only; `relayUrl` and endpoint overrides restricted to a same-origin path or the four fixed provider hosts.
- App (scoring port, UI, extraction), medium effort: 2 findings. Fixed in ab8d580: result files are validated field by field (and `__proto__`-style keys, oversized files and arrays are rejected) and a render failure shows a load error instead of a half-drawn page. The web default character limit of 200,000 is deliberately half the CLI's 400,000 (no summarize fallback in the browser) and is now commented. The review confirmed the scoring port matches the Python reference and that the result file round-trips through the Python `DocumentResult.from_dict`.
- Scoped re-review of the three fix commits (Sonnet 5.5): no findings.

### Final checks (fresh run, 2026-12-15)

`cd web && npm test`: 621 passed, 2 skipped. `npm run typecheck` clean. `npm run build` clean (initial JS 29.9 KB gzip). `scripts/smoke-worker.sh` against local `wrangler dev --local`: 4 of 4 ok. A grep for key-shaped strings finds only obviously fake test keys. No Cloudflare account change, deploy or remote call was made.

### Open for the U gate (owner)

Needs no accounts: deployment itself (route `fourfold.doyled-it.com`, `wrangler deploy`) is not done and needs the owner's OK through level 1. Not verified: live success responses and CORS from OpenAI, Anthropic, OpenRouter and Gemini (the owner declined live-key tests; the in-app Check key button reports a changed provider).

### S gate: recapture at the head of PR #33 (2026-12-20)

All twelve screenshots in `screens/web-single/` were recaptured from a fresh build of the head (desktop 1280 and phone 390, light and dark, each of: empty page, Political Compass example, SapplyValues example) and each was opened and inspected. Observed: the axis table is not clipped on desktop (headings and the "Thin evidence, runs disagree" status wrap inside their cells); on phones the results sit above the inputs and the table stacks one card per axis; the empty document shows "0 characters. Limit for this model: 200,000." with no token estimate; no horizontal scroll at 390 px (scrollWidth equals clientWidth in all twelve); the theme toggle names the theme it switches to. One defect found and fixed in this pass: an empty detection line under the provider select left a blank gap before the Model field, now hidden while empty (`.detected:empty`). Dark mode quadrant colors are the owner's choice B (2026-12-20): the palette's quadrant tints (`assets/brand/palette.json` `quadrants`, emitted as `--tint-*` by `build.mjs`) at 45% opacity over the dark plot background `#12151a`. Light mode is unchanged (source hues at 0.3). Checked in the browser: the computed quadrant fill is rgb(255,179,179) at 0.45 in dark and rgb(255,0,0) at 0.3 in light; the dark screens were recaptured and inspected, and the labels, the point and the range bars stay light and legible on the dimmed tints. The fill per quadrant is the `--qf-*` variable in `web/src/ui/styles.css`.

### Owner U review change: example and load buttons on one row (2026-12-20)

On phones "See an example" and "Load a result file" were stacked, because together they are 374 px wide plus the gap and the container is 366 px at 390 px. Below 640 px the pair is now a two column grid, each button half the row, with the label allowed to wrap inside its button. Nothing was shortened. Measured in the browser (same top for both buttons, no horizontal scroll): 390 px, two buttons of 178 x 44; 360 px, 163 x 58 (label wraps to two lines); 320 px, 143 x 58 (two lines). Phone screens in light and dark were recaptured and inspected (`phone-*-empty`, `-result`, `-sapply`), plus `phone-320-light-empty.png`. Follow-up, same day: the same rule (class `pair`) now also covers Check key with Forget my key, and the header theme button no longer wraps at 320 px. Measured at 390, 360 and 320 px: both pairs share one top, no horizontal scroll, theme button 146 x 44. Screens `phone-320-light-empty.png` and `phone-320-dark-empty.png` and the 390 px phone screens were recaptured and inspected.

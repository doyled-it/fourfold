# Fourfold: reviving pfc-llm

Date: 2026-12-14. Owner: Michael Doyle. Drafted by the overview program's
level 1 during the project walk-through.

## Intent

pfc-llm (Political Filing Clerk using LLMs) scores a document's political
position by having a model answer the Political Compass and SapplyValues
propositions as the document's author would, then plots it. It has been
dormant since August 2024. The owner wants it revived as a modern tool, renamed
**fourfold**, and then hosted as a website anyone can use.

## Goals

- A CLI that works with any OpenAI-compatible endpoint (OpenAI, OpenRouter,
  Ollama, vLLM, LM Studio and so on) and can also hand the questionnaire to a
  coding harness the user already has (`claude -p`, `codex exec`).
- Trustworthy results: a point plus its spread, not a single run's dot.
- A website at fourfold.doyled-it.com: single document first (paste text,
  upload a file, or give a URL), comparison of several documents later.
- Web access by bring-your-own-key, autodetected from the key, stored only in
  the visitor's browser, plus a guarded free mode.
- A new identity: repo and package renamed to fourfold, the AI-generated
  artwork removed, a simple four-square logo and favicon in the plot's
  quadrant colors.

## Non-goals

- A general chatbot or document store. No accounts, no server-side history.
- Keeping the old internals. Only the proposition lists and scoring formulas
  carry over.

## Anti-goals

- A visitor's API key leaving their browser for any server of the owner's.
- The free mode costing money or working as a free general-purpose LLM.
- Presenting a single run as a reliable measurement.

## Approaches considered (stack, from the research report)

Research: overview repo, `reports/pfc-llm-stack-research.md`.

- Context: whole document in context, no Chroma or embeddings (chosen).
  Retrieval only helps weak models or inputs past the window, so a
  summarize-then-score fallback handles over-long documents. Rejected: keeping
  retrieval as the main path.
- LLM access: the official `openai` SDK with `base_url`, Pydantic validation,
  one retry (chosen). Runner-up any-llm. Rejected: LiteLLM (its PyPI package
  was compromised twice in 2026).
- Harness backends: subprocess adapters for `claude -p --json-schema` and
  `codex exec --output-schema` (chosen). Runner-up: the Claude Agent SDK, which
  covers Claude only.
- Documents: MarkItDown plus PyMuPDF4LLM in Python, Docling as an optional
  extra for scans; pdf.js, Readability and mammoth.js in the browser.
- Tooling: uv, Typer, matplotlib for static plots, SVG or Plotly on the web,
  pytest with recorded responses.

## Decided by the owner

- Name: fourfold.
- Revive and modernize the tool first, then the website.
- Web: single document first, comparison in a later release.
- Results show a point plus spread from repeated shuffled runs.
- Web home: fourfold.doyled-it.com.
- Free mode: yes, with the guards below.
- Any OpenAI-compatible model, plus Claude Code and Codex as backends.
- BYOK autodetected, stored only in the browser.

## Design

### Scoring method

- Each run shuffles proposition order and answer-scale order. Propositions
  are asked in batches of about 10 to 15 per structured call.
- Answers include "not stated" alongside the agree and disagree scale. A
  "not stated" answer does not move the score. Refusals are counted.
- 3 to 5 runs per document, default 3. The result is the mean position plus
  the spread of runs, a low-confidence flag when the spread is wide or too
  many answers are "not stated", and the per-proposition answers with how
  often each was given.
- Both tests (Political Compass, SapplyValues) keep their existing
  propositions and formulas from `pfc/propositions.py`.

### CLI

- `fourfold score <file|url|->` with backend options (endpoint URL, model, or
  `--harness claude|codex`), the run count, and output as JSON and a plot.
- `fourfold plot` for one or more result files.
- No collections or database. Comparison means plotting several result files.

### Website (fourfold.doyled-it.com)

- A static front end plus a small Cloudflare Worker, on the owner's existing
  Cloudflare account.
- Extraction runs in the browser. URL fetching goes through the Worker,
  because browsers block cross-origin page reads. That proxy is limited to
  text and HTML, a size cap, and a rate limit.
- BYOK: the provider is detected from the key prefix, the key is kept in
  localStorage only (with a "forget my key" button), and calls go direct from
  the browser where the provider allows it (Anthropic and OpenRouter
  confirmed). OpenAI and Gemini are tested from the real origin before they
  are listed. A relay mode is the fallback and is labeled as passing the key
  through the Worker without storing it.
- Free mode on Workers AI:
  - Only the document text is accepted. The Worker builds the prompt, and the
    model may only answer the fixed propositions with the fixed choices.
    Anything else is discarded.
  - Turnstile plus a per-visitor daily limit.
  - A hard global daily cap in KV, below the free allowance (about 10,000
    neurons a day).
  - It refuses rather than spending past the free allowance.
  - A kill switch variable turns it off without a deploy.
  - Results are labeled with the smaller model used.

### Identity

- The GitHub repo is renamed doyled-it/pfc-llm to doyled-it/fourfold (GitHub
  redirects the old URL), and the Python package and CLI are renamed too.
- The AI-generated artwork is removed from the README and assets.
- The logo and favicon are a 2x2 grid of flat squares in the plot's quadrant
  colors. Those colors are restated as one palette used by the plot, the
  logo and the web.

## Calls made by level 1 (owner may override)

- **Web scoring runs in the browser in TypeScript.** The propositions and
  formulas move into one shared data file (JSON) that both the Python CLI and
  the web scorer load. Golden fixtures (fixed answers to expected scores) are
  tested on both sides, so the two cannot drift.
- **Plan scope.** The roadmap plans both phases now. The open questions below
  block only the web launch (its U gate), not any build work.
- **"Not stated" handling.** A "not stated" answer is dropped from its axis,
  the axis is renormalized over the answered items, and the count is
  reported. If more than a set share of an axis is "not stated", the result is
  flagged low confidence for that axis.
- **Which test shows.** Both tests are scored. The Political Compass leads,
  since it is the four-square view, and SapplyValues is a tab or flag.
- **Context limits.** A conservative default based on character count, a
  `--max-chars` override, and a known-limits table for common models.
  Summarize-then-score is an edge path with its own tests. Free mode has its
  own lower document limit.
- **Free-mode budget.** The free-mode issue first measures the neuron cost of
  one 3-run score at the free-mode document limit. If the daily cap allows
  fewer than about 20 scores a day, level 1 brings the trade-off (fewer runs,
  shorter limit, or cut) to the owner before building further.
- **Calibration.** A small set of documents with well-known positions (for
  example party manifestos across the spectrum) is part of the quality gate
  for scoring. Results must land in the expected quadrant, with the spread
  recorded.

## Open, for the owner before the web release

- Whether the repo goes public. It is AGPL-3.0 with Commons Clause and private
  today. The site works either way.
- Whether to publish the package on PyPI. The name `fourfold` is free there
  today.

## Left to the builder

- Module layout, schemas, batch size within 10 to 15, the exact spread
  measure and confidence thresholds, and the plot styling within the palette.
- Front-end framework (prefer none or very light), the per-visitor limit
  value, and the Worker route layout.

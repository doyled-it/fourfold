# Changelog

## 1.0.0

fourfold is the rebuilt pfc-llm. It scores a document's position on the Political Compass and SapplyValues and plots the result with its uncertainty shown.

### Added

- `fourfold score FILE|URL|-`: reads PDF, Word, PowerPoint, HTML, text, a URL or stdin, asks a language model every proposition several times in shuffled order, and writes one JSON result.
- URL fetching refuses redirects to loopback, private or link-local addresses and never follows the cloud metadata address.
- Backends: any OpenAI-compatible endpoint (including local servers such as Ollama), or the `claude` or `codex` agent CLI. An API key reaches only the host it is meant for.
- A basis for every answer. The model marks each answer stated, implied or not addressed and quotes the text. Only stated and implied answers are scored (weights 1.0 and 0.5). Quotes that are not in the text are demoted. The text is anonymised before scoring.
- "Not enough evidence" instead of a score when an axis has no stated or implied answers, and a range instead of a point when evidence is thin.
- `fourfold plot RESULT.json ...`: one point per result with a spread cross and ellipse, hollow dashed markers for low confidence, range bars for thin axes, and a SapplyValues progressive side bar. Colours come from the brand palette.
- A shared scoring data file (`fourfold/data/fourfold-data.json`) and golden fixtures, documented in `docs/scoring-data.md`, so other implementations can match the scores.
- Calibration anchors with recorded results (`scripts/calibrate.py`, `docs/superpowers/reports/2026-12-14-core-scoring.md`).

### Changed

- The project moved to uv and Typer. Tests run with the network blocked and replay recorded responses.
- The result file is `"schema": 2`. Result files from pfc-llm are not read.

### Removed

- The `upload`, `classify`, `ls` and `rm` commands and the Chroma database. Nothing reads `~/.pfc-llm` or `$PFC_DIR`: delete it when you no longer need it.

### Known limits

- Party-centred authoritarian texts can read libertarian on these tests, because the social items ask about the existing state (see the README).
- The codex backend is tested only against a fake executable.
- The basis weights, the 40% evidence threshold and the spread limit were chosen on a small set of anchors with one model (Claude haiku).

# Changelog

## Unreleased

### Added

- An example gallery on the site. "See an example" lists stored results for six public-domain classics and three pairs of opposing modern pieces, each scored once on `claude-haiku-5-5` with the questionnaire (3 runs) and direct placement. A picked example opens on the Score tab with a "Stored example" banner (model and date, source link), and "Add to comparison" works for examples. Copyrighted pieces ship as scores and short evidence quotes only. `scripts/gallery/score.py` scores the texts under a cost cap. The stored results are read under the evidence floor, so an axis with too little evidence shows no point; `scripts/gallery/rederive.py` refreshes the derived fields of the stored files without scoring anything.

### Changed

- A set with a point on only one axis no longer draws a band across the plot (single result, compare and SVG export). It has no mark; the notes, legend chip and tables still say which axis has no point.

### Fixed

- In the compare view, a set's thin-evidence tag no longer draws over its name label, and the "Select a marker to see its runs" hint changes to how to close while a marker is open.

### Removed

- The fake demo result (`web/public/example.json`, `npm run example`).

### Changed

- An axis below an evidence floor now shows "not enough evidence" and no point, for both methods. Before, only an axis with no evidence at all did, so a few answered items still drew a confident-looking point. The questionnaire floor is 20% of an axis's propositions with a stated or implied basis (`confidence.min_evidence_floor`); direct placement's is 8 scored passages (`direct.min_scored_floor`). The thin-evidence flags are unchanged (40% and 20 passages). The floors were tuned on the stored gallery and calibration results with no new API spend (see [the design report](docs/superpowers/reports/2026-12-23-evidence-floor-design.md)).
- A hidden axis keeps its mean, runs and range in the result file, the CLI tables and the site's tables, shown grey and marked "below the evidence floor". Only the plot point and range box go. A compass point needs both axes, so one hidden axis removes the whole marker.
- Result files are read under the current floor, so files written earlier (and the stored gallery results) hide their under-evidenced axes too. `not_enough_evidence` in a file now means no score or below the floor, not only a null mean.
- Agreement has a fourth state, "not compared", for an axis where either method has no point. Before, that case read as "mixed".
- The scoring data file is `version` 3 (the two floors). `golden-direct.json` and `aggregate_fixture.json` were regenerated on purpose to pin the floors and the new state. `golden.json` (the formula) is unchanged, and no score changes.
- The calibration script counts an axis below the floor as placing nothing.

## 1.2.0

### Added

- `fourfold score --methods questionnaire,direct`: direct passage placement (after Le Mens and Gallego, 2025) rates each sentence on an economic, an authority and a cultural scale and averages the scores. It scores one sentence per request, as the paper does, and passed the calibration anchors in [the calibration report](docs/superpowers/reports/2026-12-21-methods-direct.md). The CLI prints a second table and whether the two methods agree, disagree or are mixed. It runs by default on API backends (pass `--methods questionnaire` to skip it). With `--harness claude` or `--harness codex` the default is `--methods questionnaire`, because direct placement there is about 1,000 CLI calls per 50,000 characters; the CLI prints one line saying it was skipped and how to turn it on.
- Result `schema` 3: an additive `methods` block. Schema 2 files still load, and a file without `methods` is still written as schema 2. `plot` and the web page read both.
- `fourfold plot` (and `score --plot`) draws direct placement beside the questionnaire: a marker with a cut-out centre, joined to the solid questionnaire marker by a thin line, with its own range box under `--runs` (no run dots). Files without a `methods` block plot as before.
- The site can run direct placement. On the Score tab, tick "Also place with direct placement" (off by default) to run it after the questionnaire with the same provider, key and model. The page shows how many requests it will make (sentences times scales) before you start, warns above 500, and uses one "Scoring N of M requests" line for both stages. Each request is billed to your key. It is turned off in relay mode, whose limit of 30 requests a minute cannot carry a run. Nothing is kept if the run fails or is cancelled.
- The site draws both methods. A result with a direct block shows a second marker beside the questionnaire marker (same shape and colour with a cut-out centre, joined by a thin solid line), a Methods control (Both, Questionnaire, Direct), and a panel under the plot with each method's score, range and evidence, a verdict of agree, mixed or disagree for each axis, the quadrant sentence and a note that both methods used the same model. Selecting the questionnaire marker shows its box and numbered runs as before; selecting the direct marker shows its box and how many passages were scored. The compare view adds a direct row and an agreement line for each set, and the SVG download draws both markers. Downloaded results are schema 3 when they carry a direct block.
- A shared passage splitter, aggregation and agreement rule, with `golden-direct.json` fixtures that the Python and TypeScript sides both check.

### Fixed

- The site's Anthropic calls no longer send `temperature`. Current Claude models answer a request that sets it with HTTP 400 ("`temperature` is deprecated for this model"), so every Anthropic run on the site, questionnaire or direct, failed on `claude-haiku-5-5`. Found by a live check of direct placement.

### Changed

- The scoring data file is `version` 2 (the new `direct` section). No questionnaire score changes.

## 1.1.0

### Changed

- Plots can show every run. The site draws each result as its mean marker. Select a marker (click, tap, or Enter or Space when focused) and it opens that result's shaded range box and each run as a numbered dot at its own score, joined to the mean, with a tag giving the share where the evidence is thin. Select it again, press Escape or select empty plot space to close it. One result is open at a time in the compare view, and while one is open the other sets and their legend chips fade so it stands out. The command line plot draws means only unless you pass `--runs` (`--plot-runs` on `fourfold score`). A box edge is crisp where the evidence is enough and fades out where it is thin. The old dashed bars, hollow markers, spread crosses and ellipses are gone. A faint grid and the numbers -5 and 5 are drawn inside the compass.
- Thin evidence is stated without the box: in the marker's accessible name, in the notice under the plot, and in the CLI legend.
- The site's single view has a table of every run's score. The compare view lists each set's evidence share and run scores in its tables. The SVG download shows what is on screen: the open result's runs and range, or only the means.
- Scoring, the data file and the result file format are unchanged.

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

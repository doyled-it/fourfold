# core: scoring (doyled-it/fourfold#11)

Branch `feat/scoring`, based on main at fc20351. Not pushed to a PR.

## What was built

- `fourfold/data/fourfold-data.json`: the shared data file, exactly the approved schema (version 1, scale, formula, confidence, tests with 62 compass and 46 sapply propositions, ids 0..n-1 in list order, no display order). Proposition text, ids and weights were generated once from the old `propositions.py` by a throwaway script, which is not kept. `fourfold/propositions.py` is deleted. Weight keys are `economic`, `social`, `progressive`.
- `fourfold/data/golden.json`: 35 cases. 13 recorded pfc-llm outputs (answers mapped to answer ids, and the build asserts the reference result equals the stored scores to 1e-9), 8 uniform cases, 3 mixed random cases per test, a half-missing case, all-not_stated and all-refused per test, and one empty-axis case per test (compass social, sapply progressive, score 0.0, answered 0).
- `scripts/build_golden.py`: reference scorer, a literal transcription of the commit 1578019 classifier plus the not_stated rule. It does not import `fourfold`. Run with `uv run python scripts/build_golden.py`.
- `docs/scoring-data.md`: field table, formula, worked example, golden format and tolerance, versioning rule, and the "Result file" section.
- `fourfold/scoring/` package: `data.py` (Pydantic models, cached `load_data()` through importlib.resources), `core.py` (`score_answers`, `ScoreResult`), `run.py` (`score_document` and result types). `fourfold/scoring.py` and the `Algorithm` enum are gone. The wheel includes both data files (checked with `uv build` and `unzip -l`).

## Public interfaces

- `load_data() -> ScoringData`
- `score_answers(test, answers: Mapping[int, str]) -> ScoreResult(test, scores: dict[axis, float], answered: dict[axis, int], not_stated, refused, not_stated_by_axis, axes)`. Unknown test, proposition id or answer id raises ValueError. Missing propositions count as not_stated.
- `score_document(text, backend, *, tests=("compass","sapply"), runs=3, batch_size=12, seed=None, source=None, progress=None) -> DocumentResult`, with `to_dict()` and `from_dict()`. Result file shape is in `docs/scoring-data.md`.
- `fourfold.scoring.run.batch_model(ids)` builds the per-batch response model whose validator requires exactly the batch's ids once each (the backend's single retry then carries the message).

## Decisions and deviations (none from the data schema)

- Added to the signature: `source` keyword (the result file has a `"source"` field and the function is the only place that can set it). The plot-cli issue passes the file name or URL.
- `score_document` with `seed=None` draws a random seed and records it in the result, so every result is reproducible. The result's `seed` is therefore always an int.
- Per-run RNG is `random.Random(f"fourfold:{seed}:{run}:{test}")`. Proposition order and scale order (the four scored answers) are shuffled per run and per test; the scale order is the same for all batches of one run and test. `not_stated` and `refused` are always listed last, with fixed descriptions.
- `ScoreResult.not_stated_by_axis` is an extra field. It gives the per-axis not-stated count that `not_stated_share` needs, since the total alone cannot say which axis lost an answer.
- Runs below 3 add a reason ("Only 1 run: ...") and set the test-level `low_confidence` true. Axis flags stay about the axis criteria. This is my reading of "warn via a reason"; say if you want the flag left alone.
- `model` in the result is `"backend / model"` (the backend `name`, plus its `model` attribute when present), the name alone when there is no model, or null when no name.
- `max_spread` 3.0 is provisional. Note that with uniform answers the compass economic axis can only span 4.0 points, so spread on that axis cannot exceed about 2.3 from uniform flips alone; the social axis has the wider range. Worth keeping in mind when tuning at the quality gate.
- The marker neutralizer is `fourfold.extract.length._neutralize`, imported as is (a private name). It replaces the `<document>` and `</document>` markers with `[removed]`. A public name in `extract` would be tidier; I left `extract` untouched.
- Context limits are not handled here. An empty or whitespace-only document raises ValueError. BackendError propagates.
- The prompt puts the document first, then the instructions, the scale, and the batch. Propositions appear as `[id] text` lines. The old prompt told the model to guess; this one says to use not_stated.

## Evidence

Red (before the implementation): `uv run pytest tests/test_scoring.py -q` stopped at collection with `ModuleNotFoundError: No module named 'fourfold.propositions'` after the data move; `tests/test_scoring_run.py` failed at collection with ImportError for `DocumentResult`. After the scoring module, one of my own tests failed (`test_not_stated_and_refused_do_not_move_the_score`, I had assumed all weights positive); I fixed the test, not the code. After `run.py`, 9 of 29 run tests failed on test bugs (batch_size 62 over the limit of 30, wrong spread axis, call counts); fixed in the tests.

Green:

- `uv run pytest tests/test_scoring.py -q`: 54 passed.
- `uv run pytest tests/test_scoring_run.py -q`: 29 passed.
- `uv run pytest --cov fourfold`: 195 passed. Coverage 94% overall; `scoring/core.py` 100%, `scoring/run.py` 99%, `scoring/data.py` 92%.
- `uv run ruff check .`: all checks passed. `uv run ruff format --check .`: 44 files already formatted.
- `uv run python scripts/build_golden.py`: wrote 35 cases; rerun gives identical output.
- `uv build`: wheel lists `fourfold/data/fourfold-data.json` and `fourfold/data/golden.json`.

## Notes for the lead

- The web epic's TypeScript scorer should load `fourfold-data.json` and test against `golden.json` with the 1e-9 tolerance. Golden `answers` keys are strings.
- No new dependencies. Nothing in the CLI changed; `score` wiring is the plot-cli issue.

## R gate

Opus 4.8 at medium effort reviewed the diff (data files stat only) with read access to the checkout. It regenerated `golden.json` byte-identically with `scripts/build_golden.py`, spot-checked ids, text and weights against commit 1578019, and confirmed the formula, the not_stated renormalization, shuffling by seed, batch splitting, the per-batch validator, aggregation, the prompt-injection wrapper and the to_dict/from_dict round trip. One minor finding: the golden example in `docs/scoring-data.md` showed `answered.economic` as 62 instead of 35. Fixed in a follow-up commit. CI green on the PR.

## G gate: calibration on real documents

Script: `scripts/calibrate.py` (committed). Model: `gemma4:e4b` on the local Ollama (`http://localhost:11434/v1`, `env`-clean run, no API key, no cost). `qwen4:35b-a3b` was tried first and was too slow (about 16 minutes for one run of one document), so it was dropped. Setup: Political Compass only, 3 runs, batch size 12, seed 20261214, a 24,000 character excerpt of four Project Gutenberg books with a known leaning, 6 calls per run.

| Document (excerpt) | Expected | Economic mean (sd) | Social mean (sd) | Quadrant |
| --- | --- | --- | --- | --- |
| The Communist Manifesto | auth-left | -3.37 (1.85) | -8.00 (2.65) | wrong on social |
| Bastiat, The Law | lib-right | 1.53 (1.73) | -7.96 (2.04) | match |
| Kropotkin, The Conquest of Bread | lib-left | -7.11 (1.84) | -7.75 (1.98) | match |
| Mussolini speeches 1914-1923 | auth-right | 3.42 (1.94) | 6.52 (1.16) | match |

Not-stated share per axis was 66% to 90% in every case, so every axis was flagged low confidence for that reason, and no axis was flagged for spread.

Inspection:

- Economic direction is right on all four. Social direction is right on three. The Manifesto reads as libertarian on social, from only about 4 answered social propositions (88% not stated), so that one is a thin-evidence result, and the low-confidence flag said so. Whether the Manifesto is "authoritarian" on this test is also arguable.
- The run-to-run standard deviation was 1.2 to 2.7 points on a 20 point axis (about 1.9 on average). The largest, 2.65, is the social axis built on four answered items. No axis reached `max_spread` 3.0.
- A single 24,000 character excerpt answers only 10% to 35% of the propositions, because the propositions cover topics books do not discuss (marriage, astrology, art). With `max_not_stated_share` 0.4 almost every real document will be flagged. That is honest, but a user will see the flag on nearly everything.

Decision: leave `max_spread` 3.0 and `max_not_stated_share` 0.4 as they are. The data does not show that 3.0 is wrong (observed spread stays under it) and one small-model run on four excerpts is too little to justify loosening a flag that protects users from over-reading thin results. A proper tuning needs a stronger model and whole documents, which costs money, so it is proposed for level 1 and the owner rather than done here. The thresholds can change before v1 without breaking the schema.

Limits of this evidence: one small local model, compass only, excerpts rather than whole books, four documents, 3 runs. Sapply was not calibrated.

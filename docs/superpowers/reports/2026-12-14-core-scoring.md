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

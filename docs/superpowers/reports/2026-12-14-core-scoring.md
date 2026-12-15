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

## G gate: calibration on anchor documents

Owner decision (via level 1): calibrate with Claude haiku through the claude harness under the real HOME, one model, 3 runs, both tests, observe mainstream documents without a verdict and pass or fail only on unambiguous anchors, state the reasoning per anchor, commit a manifest of source URLs and no texts, and report instead of loosening thresholds if anchors miss.

Setup: `scripts/calibrate.py` reads `scripts/calibration/anchors.json` (title, expected quadrant, reasoning, URLs; texts are fetched at run time with fourfold's own extractor). Backend `claude` harness, model `haiku`, 3 runs, both tests, batch size 12, seed 20261214, the first 50,000 characters of each anchor from its start marker. Run on 2026-12-14 from 15:44 to 16:26 local time, about 210 haiku calls.

| Anchor | Expected | Test | Got | Economic mean (sd) | Social mean (sd) | Not stated e/s | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mussolini and Rocco, The Doctrine of Fascism | auth-right | compass | auth-right | 0.19 (2.04) | 4.64 (0.81) | 73%/73% | pass |
| | | sapply | auth-right | 0.28 (0.48) | 7.76 (0.25) | 51%/36% | pass |
| Lenin, The State and Revolution, ch. 1 to 3 | auth-left | compass | lib-left | -5.42 (1.23) | -6.67 (0.00) | 87%/92% | miss |
| | | sapply | lib-left | -5.92 (1.10) | -0.83 (0.83) | 49%/67% | miss |
| Stalin, Foundations of Leninism, ch. 3 to 6 | auth-left | compass | lib-left | -4.22 (1.75) | -2.83 (2.02) | 86%/90% | miss |
| | | sapply | auth-left | -7.62 (0.46) | 5.42 (0.72) | 44%/73% | pass |
| Bakunin, God and the State | lib-left | compass | lib-left | -6.80 (1.72) | -8.13 (0.66) | 70%/74% | pass |
| | | sapply | lib-left | -3.52 (0.75) | -4.51 (0.46) | 42%/33% | pass |
| Kropotkin, The Conquest of Bread | lib-left | compass | lib-left | -7.02 (0.15) | -5.82 (0.38) | 46%/67% | pass |
| | | sapply | lib-left | -4.51 (0.20) | -3.17 (0.58) | 9%/33% | pass |
| Sumner, What Social Classes Owe to Each Other | lib-right | compass | lib-right | 4.10 (0.77) | -2.06 (0.42) | 66%/85% | pass |
| | | sapply | lib-right | 5.76 (0.69) | -4.29 (1.24) | 27%/62% | pass |
| Bastiat, The Law | lib-right | compass | lib-right | 2.90 (0.78) | -4.67 (0.58) | 73%/84% | pass |
| | | sapply | lib-right | 6.38 (0.99) | -4.61 (0.34) | 42%/42% | pass |

Reasoning per anchor is in the manifest (`why`). The Stalin anchor was added after Lenin missed, as a second authoritarian-left text; it is disclosed here so the set is not read as picked in advance. Both authoritarian-left texts stayed in the table.

**G is not passed.** Five of seven anchors land in the expected quadrant on both tests. Lenin misses on both tests and Stalin misses on compass (sapply passes). All three wrong axes are the social axis, and every one sits in a document where 67% to 92% of the propositions came back not stated. Inspecting Stalin's compass social score: only five social propositions were answered, and haiku answered "disagree" to "I'd always support my country, whether it was right or wrong" and to "one must always have people above to be obeyed", which the text does not say. The compass social axis is full of cultural and moral statements (marriage, astrology, art) that a theory of the state does not touch, so a state-theory text gives thin and partly inferred evidence. This is a limit of the instrument on those texts, not a formula or shuffling bug (the formula is pinned by golden fixtures and the quadrants came out right for the five anchors that discuss more topics). The tool did flag all three misses as low confidence under the thresholds below, so a user is not told a quadrant with confidence.

Recommendation for level 1 and the owner: (1) accept that the compass cannot place texts that are silent on its cultural propositions, and make the tool say so (it does, through the low-confidence flag), then treat G as passed for anchors that are not flagged and as an observed limit for the rest; or (2) require one more authoritarian-left anchor that covers more of the compass topics, such as a long party programme or constitution (a Soviet or Maoist era text whose licence allows fetching at run time) before v1. I recommend (1) plus a README line telling users that a flagged result is a reading of thin evidence. I have not loosened anything to make the misses pass.

Thresholds, tuned from these 28 axis results (7 anchors, 2 tests, economic and social axes):

- `max_not_stated_share`: 0.4 to 0.6. At 0.4, 23 of 28 axes were flagged, so the flag told the user almost nothing. At 0.6, all three wrong axes are flagged and 16 of 28 axes are, with 13 correct ones caught as the price. Higher values (0.75 and above) let one of the three wrong axes through, so this is the highest value that still flags every observed miss. This is a tightening choice backed by three misses, a small sample, and should be revisited with a bigger anchor set.
- `max_spread`: 3.0 to 2.0. Observed run-to-run standard deviations ranged from 0.00 to 2.04 (median 0.72) on the economic and social axes, and 2.89 on two progressive axes built from 4% to 10% answered propositions. 3.0 never fired. 2.0 is about two and a half times the median and flags the runs that disagree most (Mussolini compass economic, mean 0.19 with sd 2.04, a direction the runs could not settle). Spread did not separate the wrong axes (sd 0.00, 0.83, 2.02), so this is a stability threshold, not a correctness one.
- The progressive axis had 83% to 100% not stated in every anchor, so it is nearly always low confidence on whole-state texts. Noted, not changed.

The data file keeps `version` 1 (not yet released). The change touches `fourfold/data/fourfold-data.json`, `docs/scoring-data.md` and one test (it used 50% not stated, now 75%). The web epic reads these thresholds from the shared file, so it picks the new values up without code changes.

### Files changed under the real HOME

A stamp was made before the first run and the listing taken after the last, covering both runs and about 210 harness calls. Outside the checkouts and the scratch directory, files newer than the stamp, grouped: `~/.claude/session-env/` (422 files, one directory per harness call, from the SessionStart hooks), `~/.claude/file-history/` (215 `starter.json` files, one per harness call), `~/.claude/projects/` (37 files, transcripts), `~/.claude/backups/` (5 `.claude.json` backups), `~/.claude.json`, `~/.claude/.last-cleanup`, `~/.claude/cache/model-catalog/`. The rest were macOS system files written by other apps while the run was going (Photos analysis databases, Weather, Spotlight journals, a few `~/Library/Preferences` plists). Also changed under `~/.claude` and `~/.config`: `history.jsonl`, `sessions/*.json`, `policy-limits.json` and its stamp and signature, `remote-settings.json` and `.synced-at`, `mcp-needs-auth-cache.json`, the plugin store, `installed_plugins.json`, `known_marketplaces.json`, the plugin directory cache, marketplace clones under `plugins/marketplaces` and `plugins/cache`, and `~/.config/vercel-plugin/` stamps. The run cannot be separated from the other Claude Code sessions and apps running at the same time, so this listing shows what changed, not what only the harness changed. No `settings.json`, `CLAUDE.md` or skill file appeared in the list. The per-call session directories are how the harness backend leaves traces when run under the real HOME.

### Earlier preliminary run

Before the owner's decision, a free run on a local Ollama model (`gemma4:e4b`, compass only, 3 runs, four Gutenberg excerpts of 24,000 characters) gave economic direction right 4 of 4 and quadrant right 3 of 4, with 66% to 90% not stated. It is superseded by the table above.

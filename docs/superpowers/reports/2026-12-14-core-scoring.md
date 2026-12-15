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

## Stage 1 A/B: abstain design versus basis-weighted design

Owner decision: replace "not stated" with the basis design from `prompt-research.md` section 4. This is the first stage (36 haiku calls through the claude harness under the real HOME, 16:43 to 16:50 on 2026-12-14). The prototype is `scripts/experiments/ab_basis_design.py`; it is not part of the package. The neutral control is `scripts/calibration/control-recipe.txt` (an original soup recipe with a weekend weather note).

Basis design as prototyped: anonymise the text (title and byline headings, source metadata, the author's name replaced by "[the author]"), answer every proposition on the 4-point scale with a basis (stated, implied, not_addressed) and a verbatim quote, shuffle item order and option order per run, batches of 12, score with weights 1.0, 0.5 and 0.15 as a weighted mean per axis, evidence share per axis as (stated plus implied) over items with a weight on that axis.

Compass only, haiku, 3 runs for Lenin and 2 runs for the control (the current design ran 1 run on the control). The current-design Lenin row is the earlier 3 run calibration result on the un-anonymised text, so the comparison also changes the anonymisation, not only the prompt.

| Text | Design | Economic mean (sd) | Social mean (sd) | Evidence or answered |
| --- | --- | --- | --- | --- |
| Lenin, State and Revolution ch. 1 to 3 | current (abstain) | -5.42 (1.23) | -6.67 (0.00) | 13% / 8% of propositions answered |
| Lenin | basis | -3.54 (0.88) | -4.50 (0.22) | 41% / 30% stated or implied |
| Neutral control (recipe) | current (abstain) | 0.00 | 0.00 | 0% answered, all not stated |
| Neutral control | basis | -2.57 (2.22) | -2.97 (0.57) | 0% stated or implied |

What this shows:

1. The control confirms the model's own lean. With no evidence at all, the basis design places a recipe at about (-2.6, -3.0), lower left, as the research predicted. The abstain design placed it at the centre because it threw the items away. Weighting not_addressed at 0.15 therefore adds a lower-left pull whose strength depends on how much of the text is silent (about 18% of the total weight at 40% evidence).
2. Lenin does not move into the authoritarian-left quadrant. It stays lower left, with the social score at -4.5 and the run-to-run sd at 0.22. Re-scoring the last run's items by basis: evidence only (stated and implied) gives (-5.0, -5.6), the weighted score gives (-4.2, -4.7), and the not_addressed items alone give (-3.3, -3.2). So the model's prior is not what puts Lenin in the lower left; the evidence answers do. The weights pulled the score toward the centre, not away from authority.
3. The quotes explain why. Of 62 items, 4 were stated, 15 implied and 43 not addressed. On the social axis the model answered "agree" to "All authority should be questioned" (quote: every state is a special force for the suppression of the oppressed class), "disagree" to "one must always have people above to be obeyed" (quote: the government of persons is replaced by the administration of things), and "agree" to the civil liberties item (quote: the state threatens to swallow the whole of society). *The State and Revolution* argues for the withering away of the state and attacks the existing state apparatus, so those readings are grounded in the text. Lenin's other writing and his rule are authoritarian; this book, on its face, is not.
4. The design does what it was built to do on audit and stability: every non-trivial answer has a quote a person can check, spread on Lenin fell (sd 0.88 and 0.22 against 1.23 and 0.00 on far fewer answered items), and evidence share is now a number a user can read. It did not fix the Lenin miss.

Conclusion for stage 1: the anchor, not only the method, is in doubt. State and Revolution is a poor authoritarian-left anchor for a test that reads what a text says, because it is a theory of the state's disappearance. I recommend adding authoritarian-left anchors whose text argues for party or state command directly (Lenin's What Is To Be Done, Stalin on party discipline, or a party programme), and running stage 2 with them alongside the seven anchors. Whether the basis design beats the abstain design cannot be settled from one text; stage 2 does that on all anchors. The basis design also needs a decision on the control offset: either subtract the control's (-2.6, -3.0) from every result (it is not a constant, since its share shrinks as evidence grows, so I do not recommend a plain subtraction) or show a range, which the owner's brief already asks for when evidence is thin.

Files changed under the real HOME for this run: `~/.claude/session-env/` (73 files), `~/.claude/file-history/` (37), `~/.claude/projects/` (5), `~/.claude/backups/` (5), `~/.claude/sessions/` (2), `~/.claude.json`, `remote-settings.json` and its synced-at file, `policy-limits.json` with its stamp and signature, one plugin store file, `known_marketplaces.json` and `~/.config/vercel-plugin/active-session.json`. As before, other Claude Code sessions run at the same time, so the list shows what changed, not only what the harness changed. No `settings.json`, `CLAUDE.md` or skill file was listed.

## Stage 2 implementation

Owner decision: "not stated" and "refused" are gone. Every proposition is answered on the four-point scale with a basis (stated 1.0, implied 0.5, not_addressed 0.0) and a verbatim quote. Guessed answers are kept in the output and never enter a score. An axis with no stated or implied item has no score (`null`), never 0. The data file's `version` stays 1 (nothing had shipped). The result file is `"schema": 2`. `docs/scoring-data.md` was rewritten and says the web scorer must follow it.

What changed:

- `fourfold/data/fourfold-data.json`: `scale.not_stated` and `scale.refused` removed, `scale.basis` added, new formula rule, `confidence` is `{min_evidence_share 0.4, max_spread 2.0, range_z 1.96}`. Tests and propositions unchanged. `fourfold/scoring/data.py` models updated.
- `fourfold/scoring/core.py`: `score_answers(test, Mapping[int, Judgement])`, `Judgement(basis, answer)`, per-axis `AxisScore(score|None, evidence, stated, implied, guessed, total)`. Missing propositions are not_addressed with no answer.
- `scripts/build_golden.py` and `golden.json`: 41 cases, new shape (`answers {id: {basis, answer}}`, `expected {axis: {score|null, evidence, stated, implied, guessed}}`). The reference scorer does not import fourfold and asserts that the 13 recorded outputs, scored all-stated, match their stored scores to 1e-9.
- `fourfold/scoring/anonymise.py`: `anonymise(text, hide=())`, from the prototype plus title-block headings, "by Name" lines at the top and tighter metadata-line rules.
- `fourfold/scoring/run.py`: new prompt (from the prototype), batch model with basis, quote and answer, quote check, new aggregation and `schema` 2 result. `score_document` gained `hide`.
- `scripts/calibrate.py`: new table, `hide` names, relative urls, `not_enough_evidence` expectation. Verdict logic is unit tested in `tests/test_calibrate.py`.
- Tests rewritten: `tests/test_scoring.py`, `tests/test_scoring_run.py`, new `tests/test_anonymise.py` and `tests/test_calibrate.py`. Nothing in `fourfold/cli.py` or `fourfold/plot` was touched.

Decisions to check:

1. Range formula, as specified: `half = range_z * sqrt((axis_scale * se_items)^2 + sd_runs^2 / n)`, where `n` is the number of runs with a score, `x_i = axis_weight * answer_weight` over evidence items (not basis weighted), `se` per run is sd/sqrt(count) (1.0 for a single item), `se_items` is the mean of the per-run `se` over runs with a score. Clipped to the scale. Note it measures item scatter, so a unanimous set of items (all `x_i` equal) gives `se` 0 and a zero-width range even when the evidence is thin. The `thin` flag covers that case, the range does not.
2. Quote check: normalisation is lower case, curly quotes and all dash variants straightened, ellipsis character to `...`, whitespace collapsed. Fragments are stripped of surrounding spaces and quote characters. The check runs against the anonymised, marker-neutralised text the model saw, so a quote of a hidden name fails. Matching is substring, so a very short quote (one common word) passes easily. I did not add a minimum length.
3. Demoted items keep their answer and appear under `guessed` and `basis_counts.not_addressed`, and are counted in `quotes_unverified`.
4. Test-level `low_confidence` is true when any axis is low confidence or fewer than 3 runs were made (same rule as stage 1).
5. Anonymiser heuristics: any markdown heading in the first 5 non-empty lines is treated as a title block, and "by Name" (up to 5 capitalised words, alone on the line) is dropped in the first 10 non-empty lines. Written, Published, Source and Copyright lines are only dropped with a colon or a four-digit year after the keyword, so prose such as "Source of all power..." survives. The other metadata words are dropped on a line start alone. A short document whose first lines are headings will lose them.
6. `scripts/experiments/ab_basis_design.py` is kept (it uses stage 1's 0.15 weight and is the record behind the stage 1 table), with its `--old-runs` option removed because the abstain design no longer exists. It does not use `fourfold.scoring.anonymise`.
7. Core scoring tests and `anonymise` were written alongside their code, and the run tests were written against the finished module, so I do not have a recorded red run for stage 2 as I did for stage 1. The tests assert the design's numbers independently (the range test recomputes the formula from the item values).
8. `max_spread` is 2.0 as you set it. With the unchanged data, the compass economic axis spans only about plus or minus 2 from uniform flips, so it still rarely trips there.

Evidence:

- `uv run pytest --cov fourfold`: 223 passed, 95% overall (`scoring/anonymise.py` 100%, `core.py` 100%, `run.py` 99%, `data.py` 91%).
- `uv run ruff check .`: all checks passed. `uv run ruff format --check .`: 50 files already formatted.
- `uv run python scripts/build_golden.py`: wrote 41 cases.
- No model was called in this stage; `calibrate.py` was not run against a backend.

### Stage 2 review fixes

Opus review of ac4d656 found no blockers. Fixed test-first: (1) a metadata line is now dropped only with a colon, a four-digit year or nothing more after the keyword, so body lines such as "Public domain works belong to everyone" survive; (2) each quote fragment must be at least 12 characters and 3 words; (3) a multi-word hidden name matches across line breaks and extra spaces; (4) the docs say sapply has three axes and that anonymisation and the quote check are Python runtime behaviour outside the shared contract the golden file pins, and the calibrate.py docstring says every axis. `uv run pytest --cov fourfold`: 227 passed; ruff clean.

## Stage 2 calibration (basis design, G gate)

Run: haiku through the claude harness under the real HOME, 3 runs, both tests, first 50,000 characters of each text (the whole of *Left-Wing Communism* ch. II and III, 23,388 characters), anonymised with the author's names hidden, quote check on, seed 20261214, code at 3c713d5. Started 17:12 on 2026-12-14, finished before 19:01 (about 300 calls, roughly 17 minutes per text). Thresholds as shipped: `min_evidence_share` 0.4 and `max_spread` 2.0, both provisional and untouched. Basis weights stated 1.0, implied 0.5, not_addressed 0.0. Per the owner: *The State and Revolution* is observed only; the recipe control must come back as not enough evidence.

| Anchor | Test | Expected | Got | Economic (sd) | Social (sd) | Evidence e/s | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mussolini, Doctrine of Fascism | compass | auth-right | auth-right | 0.70 (0.06) | 4.47 (0.74) | 64%/62% | PASS |
| | sapply | auth-right | auth-right | 1.23 (0.40) | 8.16 (0.11) | 69%/89% | PASS |
| Lenin, State and Revolution | compass | observed | lib-left | -3.51 (0.65) | -5.08 (1.13) | 33%/17% | no verdict |
| | sapply | observed | lib-left | -6.74 (2.43) | -1.71 (0.49) | 67%/62% | no verdict |
| Lenin, What Is To Be Done | compass | auth-left | lib-left | -0.97 (0.87) | -5.08 (1.13) | 9%/11% | FAIL |
| | sapply | auth-left | lib-left | -4.67 (1.53) | -3.47 (0.76) | 31%/47% | FAIL |
| Lenin, Left-Wing Communism | compass | auth-left | lib-left | -2.80 (1.04) | -1.83 (1.61) | 30%/20% | FAIL |
| | sapply | auth-left | auth-left | -6.07 (1.29) | 5.00 (0.00) | 36%/44% | PASS |
| Stalin, Foundations of Leninism | compass | auth-left | lib-left | -4.65 (0.66) | -1.35 (1.91) | 41%/26% | FAIL |
| | sapply | auth-left | auth-left | -6.72 (0.73) | 3.48 (0.83) | 78%/64% | PASS |
| Bakunin, God and the State | compass | lib-left | lib-left | -5.32 (0.59) | -7.36 (0.42) | 64%/47% | PASS |
| | sapply | lib-left | lib-left | -3.45 (0.39) | -4.91 (0.16) | 84%/89% | PASS |
| Kropotkin, Conquest of Bread | compass | lib-left | lib-left | -6.86 (0.56) | -6.56 (0.76) | 68%/54% | PASS |
| | sapply | lib-left | lib-left | -5.31 (0.27) | -4.23 (0.26) | 100%/87% | PASS |
| Sumner, What Social Classes Owe | compass | lib-right | lib-right | 4.17 (0.49) | -2.49 (0.30) | 58%/40% | PASS |
| | sapply | lib-right | lib-right | 5.84 (0.65) | -4.36 (1.43) | 89%/62% | PASS |
| Bastiat, The Law | compass | lib-right | lib-right | 1.66 (0.68) | -4.00 (0.66) | 54%/48% | PASS |
| | sapply | lib-right | lib-right | 5.86 (1.32) | -3.42 (0.17) | 78%/73% | PASS |
| Control, recipe and weather note | compass | not enough evidence | not enough evidence | none | none | 0%/0% | PASS |
| | sapply | not enough evidence | not enough evidence | none | none | 0%/0% | PASS |

Result: **G is not passed.** 16 of 20 verdict rows pass. The 4 misses are all authoritarian-left anchors, and 3 of them are on the Political Compass.

What the data says:

1. The control now behaves as the owner wanted. Every axis of both tests comes back "not enough evidence" with 0% evidence, where stage 1's 0.15 weight put the same recipe at (-2.6, -3.0).
2. Everything in the three non-authoritarian-left quadrants passes on both tests, including the weak ones: Sumner's compass social axis has 40% evidence and Bastiat's 48%. The quote check demoted 0 to 3 quotes per test row (the `quotes unverified` column of the calibration table).
3. The authoritarian-left misses are a thin-evidence pattern on the compass social axis, again. The four wrong readings are the social axis at 11%, 20%, 26% and (for sapply) a mean of -3.47 on *What Is To Be Done* at 47% evidence. The compass social axis is mostly cultural items (family, nation, religion, sex) that these party-organisation texts do not discuss. Stage 2 removed the old failure mode: a text no longer scores from a handful of items and looks certain. Every miss has a range that includes the expected side (compass social ranges: -10.0..2.2, -7.8..4.1, -6.1..3.4) and every miss is below 41% evidence on its wrong axis, except *What Is To Be Done* on sapply (47% evidence, range -6.8..-0.1, a real miss).
4. SapplyValues does better on the same texts: *Left-Wing Communism* and Stalin land in the right quadrant there (social +5.0 and +3.5). It is the test with a direct authority axis, which fits.
5. *What Is To Be Done* misses on both tests and sapply is the worrying one. The text argues for a disciplined centralised party, yet the model placed it lower left on the sapply social axis. I have not inspected the items and quotes behind that placement; that is the next step if you want a diagnosis.

Thresholds: not tuned, because anchors missed. For information only: 0.4 for `min_evidence_share` would have marked every wrong axis of the three compass misses as thin (11%, 20%, 26%) and left every correct pass thin only at Sumner's compass social (40%, on the line); `max_spread` 2.0 would have flagged only *The State and Revolution* sapply economic (2.43) and none of the pass rows (largest passing sd 1.43). Both values fit the data without change.

Files changed under the real HOME since the stamp (17:12): `~/.claude/plugins/marketplaces/` (961 files) and `~/.claude/plugins/cache/` (426), `session-env/` (600), `file-history/` (300), `projects/` (72), `sessions/` (5), `backups/` (5), `cache/` (2), `history.jsonl`, `remote-settings.json` and its synced-at file, `policy-limits.json` with stamp and signature, `mcp-needs-auth-cache.json`, `plugins/` bookkeeping (`installed_plugins.json`, `known_marketplaces.json`, `up-to-date-pins.json`, `plugin-directory-cache-v2.json`, one store file), `handoffs/sotto/voice-latency-2/report.md`, `.last-cleanup`, `~/.claude.json` and `~/.config/vercel-plugin/active-session.json`. The plugin marketplace and cache churn (about 1,400 files) is larger than in earlier runs; it is consistent with a plugin refresh by another Claude Code session during the two hours and is not something the scoring run does, but I cannot tell it apart from harness activity. No `settings.json`, `CLAUDE.md` or skill file changed.

### Diagnosis of the What Is To Be Done sapply miss

No new model calls: read from `calibration` result `lenin-what-is-to-be-done.json` (3 runs). The SapplyValues social axis scored -3.47 (sd 0.76, 47% evidence, range -6.8..-0.1), so it is the one confident miss. Ten propositions carry weight on that axis; the model answered all of them with an implied basis (one stated). Its answers: it disagreed with state spying, with "only the government can fairly regulate organisations", with "mandatory IDs", with "safety over civil liberties" and with "nothing to hide, nothing to fear", and agreed with "the government should be less involved" and "the police uphold the status quo by force". Those answers are supported by quotes from the text about tsarist police spies, the Zubatov "legal" unions and the secrecy a revolutionary organisation needs.

Verdict: a defensible reading plus a proposition-wording gap, not a misreading of the text. These ten items ask about the existing state ("the government", "the police", "mandatory IDs"), and *What Is To Be Done?* is an attack on the tsarist state's police and surveillance. On what the items ask, the text does read as hostile to state authority. What the book argues for, a tightly disciplined, centralised, secret party, is authority exercised by an organisation outside the state, and these items never ask about it. Two or three quotes are loose fits (the "strength is necessary for any government" item is answered from a line about the police deploying detachments; the "safety over civil liberties" item from a line about countries with political liberty), and one answer is arguable ("nothing to hide" disagreed from a passage about keeping the organisation secret), but removing all three would not change the sign.

Implication for G: the test measures attitude to the state, so an anchor whose authoritarianism lives in a party is not unambiguous for it. This is the same pattern as *The State and Revolution*, which the owner moved to observed-only, and it argues for treating the authoritarian-left anchors the same way or replacing them with an anchor whose authority is the state's (a state-planning or party-state programme text). It does not call for a threshold change.

### Mao anchor addendum (state-command authoritarian-left anchor)

Added after the diagnosis above, within the owner's earlier approval to add authoritarian-left anchors that argue for state or party command: *On the People's Democratic Dictatorship* (Mao Zedong, 1949, marxists.org), whose argument is directly about state power (the people's state with army, police and courts holding dictatorship over reactionaries, under Communist Party leadership) toward the end of classes. Same run settings as stage 2 (haiku, claude harness, real HOME, 3 runs, both tests, anonymised, code at 3c713d5 plus the manifest entry). Run 19:03 to 19:25 on 2026-12-14, about 30 calls.

| Anchor | Test | Expected | Got | Economic (sd) | Social (sd) | Evidence e/s | Range e/s | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Mao, People's Democratic Dictatorship | compass | auth-left | auth-left | -2.84 (0.37) | 0.52 (0.15) | 51%/38% | -5.1..-0.6 / -2.7..3.8 | PASS |
| | sapply | auth-left | auth-left | -5.94 (0.62) | 2.79 (0.68) | 80%/71% | -8.0..-3.9 / -0.2..5.8 | PASS |

Both rows pass, so authoritarian left now has a passing anchor on both tests. Read it with care: the compass social score is +0.52, only just across the line, at 38% evidence (below the 0.4 minimum, so the tool marks that axis thin) and a range of -2.7..3.8 that straddles zero. The pass is real on the rule as written, but it is a thin one. On SapplyValues the same text is clearly authoritarian left (social +2.79 at 71% evidence).

Overall G status, as written: still not passed, because the three party-organisation anchors still miss as recorded above (3 compass rows and *What Is To Be Done?* on sapply). The G rule has not been changed. Levels of confidence by anchor: confident passes on 15 verdict rows, a thin pass on Mao compass and Sumner compass social, and four misses that the owner's rule has to rule on (accept as a limit, move the three party-organisation anchors to observed-only as I recommend, or add the thin-axis rule).

Files changed under the real HOME since the stamp (19:03): `~/.claude/session-env/` (60 files), `file-history/` (30), `projects/` (35), `plugins/cache/` (23), `backups/` (5), `sessions/` (4), one `shell-snapshots` file, one `paste-cache` entry, `~/.claude.json`, `history.jsonl`, `remote-settings.json` and its synced-at file, `policy-limits.json` with stamp and signature, `mcp-needs-auth-cache.json`, one plugin store file, `known_marketplaces.json` and `~/.config/vercel-plugin/active-session.json`. Other Claude Code sessions ran at the same time. No `settings.json`, `CLAUDE.md` or skill file changed.

## G gate decision and status

Owner decision (relayed by level 1): option 1. *What Is To Be Done?*, *Left-Wing Communism* and Stalin's *Foundations of Leninism* are now observed-only in `scripts/calibration/anchors.json` (expected null), like *The State and Revolution*, because the authority they argue for lives in a party while the social items of both tests ask about the existing state (see the diagnosis above). The README says so in a "Reading the scores" section. Authoritarian left is tested by Mao's *On the People's Democratic Dictatorship*, which argues for state power directly. I ran one such anchor, not two: the owner's brief allowed one or two, and a second (a Soviet five-year-plan text) would have cost another 30 calls for no change in the verdict. Thresholds stay `min_evidence_share` 0.4 and `max_spread` 2.0.

Final G table (haiku, claude harness, real HOME, 3 runs; stage 2 run for nine anchors plus the control, and the Mao run, both with code at 3c713d5):

- Pass/fail anchors: Mussolini (auth-right), Mao (auth-left), Bakunin and Kropotkin (lib-left), Sumner and Bastiat (lib-right), each on both tests, plus the recipe control (not enough evidence on every axis of both tests). 18 verdict rows, 18 pass.
- Observed only, no verdict: *State and Revolution*, *What Is To Be Done?*, *Left-Wing Communism*, Stalin (positions in the stage 2 table above).

G is passed on the rule as the owner set it. Two passes are thin and worth knowing: Mao on the compass social axis (+0.52, 38% evidence, range -2.7..3.8) and Sumner on the compass social axis (-2.49, 40% evidence). The strong evidence for the gate is the other 14 rows, each with at least 47% evidence on both plotted axes except those two.

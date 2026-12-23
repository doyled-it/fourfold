# Evidence floor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or subagent-driven-development) to implement this plan task by task. Steps use checkbox syntax.

**Goal:** An axis below an evidence floor shows "not enough evidence" and no plot point, for both methods, in Python and TypeScript.

**Architecture:** Two new floors live in the shared data file (version 3). `not_enough_evidence` becomes a real flag (no data, or below the floor) instead of `mean is None`. A hidden axis keeps its mean, runs and range so tables can show them in grey; every plot, agreement and summary path asks `has_point(axis)` instead of `mean is not None`. The floor is also applied when result files are read, so stored files and the gallery obey it. Agreement gains a fourth state, `not_compared`.

**Tech Stack:** Python 3.12 (pydantic, typer, matplotlib, pytest, ruff), TypeScript (vitest, esbuild site).

**Spec:** `docs/superpowers/reports/2026-12-23-evidence-floor-design.md` (approved by the owner 2026-12-23 with the grey-numbers change).

## Global Constraints

- Questionnaire floor `confidence.min_evidence_floor` = 0.2 (share of stated or implied items, mean over runs). Thin flag `min_evidence_share` stays 0.4.
- Direct floor `direct.min_scored_floor` = 8 scored passages. Thin flag `direct.min_scored` stays 20.
- Data file `version` 2 to 3. `golden.json` (score_answers) must not change. `golden-direct.json` and `web/tests/fixtures/aggregate_fixture.json` are regenerated deliberately.
- Hidden axis: keep mean, spread, min, max, per_run, range; set `not_enough_evidence` true, `low_confidence` true; only the plot point goes.
- Copy for a hidden questionnaire axis: "not enough evidence. Only 8% of the propositions have a stated or implied basis (the minimum is 20%), so it has no score." Direct: "not enough evidence. Only 1 of 279 passages were scored on this axis (the minimum is 8 passages), so it has no score."
- Agreement: an axis with no point is `not_compared` (label "not compared"), never agree or disagree.
- No em dashes anywhere. No API spend.

## Review Focus

- A result file written before the change (floor not baked in) must hide axes on load in both languages.
- Axis exactly at the floor (share 0.2, 8 passages) keeps its point.
- One method hidden, the other drawn: plot message names the method that has no point.
- Compass marker needs both axes: one hidden axis removes the whole marker, legend says why.
- Zero-evidence axis (mean None) still behaves as before.

## Tasks

### Task 1: data file and loaders
Files: `fourfold/data/fourfold-data.json`, `fourfold/scoring/data.py`, `web/src/scoring/data.ts`, `docs/scoring-data.md`, `tests/test_data.py`, `web/tests/data.test.ts`.
Produces: `data.confidence.min_evidence_floor: float`, `data.direct.min_scored_floor: int`; validator rejects floor > thin value.
- [ ] Test: version is 3; floors 0.2 and 8; floor not above thin value (Python and TS).
- [ ] Implement; docs.

### Task 2: Python scorers
Files: `fourfold/scoring/run.py`, `fourfold/scoring/direct.py`, tests `tests/test_run_aggregate.py` (name per repo), `tests/test_direct.py`.
Produces: `AxisResult`/`DirectAxisResult.not_enough_evidence` true when mean None or below floor; `fourfold.scoring.axes.has_point(axis) -> bool` (mean is not None and not not_enough_evidence); reasons per Global Constraints.
- [ ] Tests: share 0.19 hidden with mean kept, 0.2 kept; 7 passages hidden, 8 kept; zero evidence unchanged.
- [ ] Implement.

### Task 3: floor on read (Python)
Files: `fourfold/scoring/run.py` (`DocumentResult.from_dict`), `fourfold/scoring/direct.py` (`DirectResult.from_dict`), tests.
- [ ] Test: a dict with share 0.08, not_enough_evidence false loads with flag true, low_confidence true and the reason appended.
- [ ] Implement `apply_floor`.

### Task 4: agreement state (Python)
Files: `fourfold/scoring/agreement.py`, `scripts/build_golden_direct.py`, `fourfold/data/golden-direct.json`, `tests/test_agreement.py`.
Produces: `AgreementState` adds `"not_compared"`; `axis_agreement` returns it when any input is None; `compare_direct` passes None for hidden axes.
- [ ] Tests, then regenerate golden-direct.json via the script and review the diff.

### Task 5: CLI and plot
Files: `fourfold/cli.py`, `fourfold/plot/plot.py`, `tests/test_cli*.py`, `tests/test_plot*.py`.
- [ ] Tests: hidden axis produces no marker and legend note; message names which method lacks a point; text tables show grey/"below the evidence floor".
- [ ] Implement via `has_point`.

### Task 6: TypeScript scorers and fixture
Files: `web/src/scoring/aggregate.ts`, `direct.ts`, `directRun.ts`, `web/tests/fixtures/make_aggregate_fixture.py`, `aggregate_fixture.json`, tests.
- [ ] Mirror Task 2 against the regenerated fixture.

### Task 7: TypeScript read path and agreement
Files: `web/src/ui/resultFile.ts`, `web/src/scoring/agreement.ts`, `web/src/ui/methods.ts`, tests.
- [ ] Mirror Tasks 3 and 4.

### Task 8: site, compare, SVG
Files: `web/src/ui/{summary,results,plot,cloud,directPlot,compare,comparePlot}.ts` and tests.
- [ ] Replace `mean === null` point checks with `hasPoint`; grey rows labelled "below the evidence floor"; accurate single-method plot message; SVG export follows.

### Task 9: scripts, docs, changelog
Files: `scripts/calibrate.py`, `scripts/build_samples.py`, `README.md`, `CHANGELOG.md`.

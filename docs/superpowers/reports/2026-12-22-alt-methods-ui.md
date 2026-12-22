# alt-methods part 2: direct placement in the plot, site and compare (build state)

Branch `doyled-it/alt-methods-ui`. Gate D approved by the owner on 2026-12-22 as mocked up (`docs/superpowers/mockups/alt-methods-direct.html`).

## Build state

| Task | What | Worker branch | State |
| --- | --- | --- | --- |
| 0 | Harness backends default to `--methods questionnaire` | on the issue branch (d3b1187) | done |
| 1 | CLI plot draws both methods | alt-t1-cliplot | merged |
| 2 | TS direct scorer, provider reply kind, schema 3 read and write | alt-t2-scorer | merged |
| 3 | Single view: markers, Methods toggle, agreement panel | alt-t3 | merged |
| 4 | Compare view and SVG export | alt-t4 | merged |
| 5 | Score tab opt-in | alt-t5 | merged (plus progress total fix) |
| 6 | Docs, screens (gate S), full checks | lead | done |

Decisions made during the build (not in the mockup): direct placement is disabled in relay mode, because the Worker's relay limit is 30 requests a minute and a run needs about 1,000.

The relay is unchanged: `web/worker/` has no diff against main.

## Full checks (once, on the merged branch)

| Command | Result |
| --- | --- |
| `uv run pytest -q` | 474 passed |
| `uv run ruff check .` and `ruff format --check .` | clean |
| `cd web && npm test` | 61 files passed, 1 skipped; 1105 passed, 2 skipped |
| `cd web && npm run typecheck` | exit 0 |
| `cd web && npm run build` | ok, initial JavaScript 51.5 KB gzip |

## Screen gate (S)

Screenshots are in `docs/superpowers/reports/screens/alt-methods/`. They come from the built site loaded with fixture result files (single and compare) or with the provider route held open (Score tab); the CLI PNGs come from `scripts/build_samples.py` data. The lead opened the files marked "seen"; the rest were taken by the workers, who also opened them. No live provider call was made. Run dots, direct ranges, passage counts, the Sapply numbers and the sample sentences in the fixtures are illustrative, as in the mockup; the questionnaire and direct means come from the calibration anchors.

| View | Files | Seen by lead | Result |
| --- | --- | --- | --- |
| CLI plot, means | `cli-both-methods.png`, `cli-both-methods-three.png` | first | Solid questionnaire marker, cut-out direct marker, thin connector, "Method" legend. |
| CLI plot, `--runs` | `cli-both-methods-runs.png` | yes | Direct range box with "Direct: n of N passages", no run dots; questionnaire box and numbered dots as before. |
| Single view, 1280 light and dark | `single-1280-*.png` | light direct-open, dark panel-open | Both markers and connector read apart. The direct passage tags sit over the grid numbers and the "Questionnaire" label touches the axis line; cosmetic. |
| Single view, 390 light and dark | `single-390-*.png` | light panel-open | Methods panel stacks to one block per method and per axis; verdict pills carry an icon and text; no horizontal scroll. |
| Compare, 1280 light | `compare-1280-light.png` | yes | Six sets plus lenin and plain; connectors; key and legend; Sumner and Bastiat markers stay distinct. |
| Compare, 390 dark, direct open | `compare-390-dark-direct-open.png` | yes | Toggle and key fit; others fade; the passage tag can overlap the faded neighbour's label (Mao over Mussolini); cosmetic. |
| Compare tables, 390 light | `compare-390-light-tables.png` | yes (cropped) | One table per set and method, "one pooled score", agreement list with icon, text and quadrant sentence; Lenin shows the disagree case. |
| Score tab, 390 dark | `score-C-390-dark.png` | yes | Checkbox on, cost line, the "A lot of requests" warning above 500, Score button. |
| Score tab, 1280 light | `score-B-1280-light.png` | yes | Checkbox on, 69 requests, no warning. |
| Other states | `score-A`, `D`, `E`, remaining `single-*` and `compare-*` | by the workers | Not re-opened by the lead. |

Known cosmetic items: the Score tab states the request count twice (in the option and under it); a passage tag can sit over a grid number or a neighbour's label; the dark compare tables are long at 390 px. None blocks use.

## Review

Round 1: Opus 4.8 at high effort (key and provider handling changed), as a nested Orca worker with a prepared diff package (lockfiles, binaries and the mockup as stat only). It found two things and nothing in the key, provider, untrusted-file, parity, or Python areas.

| Finding | Severity | Verified | Fix |
| --- | --- | --- | --- |
| A text with zero passages left the opt-in ticked and enabled, so the questionnaire ran and was billed, then the direct stage threw and its result was discarded. | medium | Reproduced with a failing test (`state.direct` stayed true after the text shrank to no passages). | `refresh` in `app.ts` now switches the opt-in off and disables the checkbox when the count is 0. |
| Compare axis table: the "no data" cell on a questionnaire row used colspan 6 beside a Method cell, adding a stray column. | nit | Reproduced with a failing test (`colspan` was "6"). | `compare.ts` uses 5 in both cases. |

Both fixes were written test first and the full web suite passed afterwards (1107 passed, 2 skipped; typecheck exit 0). The fix is a few lines in two files and is pinned by the two new tests, so no second Opus round was run; the lead checked it. One review round of the two allowed was used.

## Not exercised

- A real two-stage run in a browser with a live provider (fake-ask app tests only).
- Provider acceptance of the `["number","null"]` score type in the structured-output schema, since no live calls are allowed. The Anthropic and OpenAI-compatible wires send it; a provider that rejects it would fail the first direct request with the provider's message.
- A keyboard and screen reader pass on the new markers, toggle and checkbox.

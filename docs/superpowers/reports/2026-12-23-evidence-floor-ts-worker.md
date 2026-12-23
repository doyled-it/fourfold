# Evidence floor, TypeScript side (fourfold#55): worker report

Branch `doyled-it/ef-ts`, commits `b31663e`, `95115a3`, `72572ee` on top of `16cd536`.

## What changed

- `web/src/scoring/point.ts` (new): `hasPoint(axis)`.
- `scoring/aggregate.ts`: `hidden` from the evidence floor, the questionnaire "not enough evidence" reason (`notEnoughEvidence`), `applyFloor` (twin of `run._apply_floor`).
- `scoring/direct.ts`: `hidden` from `min_scored_floor`, `directReason` (twin of `_reasons`), `percentText` (Python half-to-even `:.0%`), `applyDirectFloor`.
- `scoring/directRun.ts`: uses `directReason`, so a text run words the floor reason like the CLI. Its private `reasonsFor` and `percent` are gone.
- `scoring/agreement.ts`: fourth state `not_compared`, and `comparable(axis)` (twin of `_point`).
- `ui/resultFile.ts`: `applyFloor` and `applyDirectFloor` after cleaning. Reading twice does not duplicate a reason.
- `ui/summary.ts`, `cloud.ts`, `plot.ts`, `directPlot.ts`, `comparePlot.ts`: `hasPoint` everywhere a mean meant a point (markers, clouds, bands, strip, thin tags and sentences, summaries).
- `ui/floorCell.ts` (new): grey cell helper. `ui/results.ts`, `methods.ts`, `compare.ts` keep the numbers (runs, mean, range) in grey with a "below the evidence floor" label; status reads "Not enough evidence". CSS: `.below-floor`, `.floor-label`, `.verdict-not_compared`. Icon `notCompared`.
- `ui/missing.ts` (new): wording for what a method lacks, used by the plot notes.
- `ui/methods.ts`: `agreementFor` passes null mean and range for a hidden axis; the quadrant name ignores a hidden axis.

## Copy I chose

- Verdict: "Not compared", reason line "One method has no point on this axis." (was "no score").
- Single plot with direct placement and no questionnaire point: message "No questionnaire point" and a note "No questionnaire point (economic and social axes below the evidence floor); direct placement still has a point." Without direct placement the old message "Not enough evidence on either axis" stays (it is accurate there).
- Compare notes: "A: no questionnaire point (economic axis below the evidence floor); direct placement still has a point", and "... and no direct placement point (...)" when both lack one. Axes with no data at all read "no evidence on the economic axis".
- Compare legend chip: "no point from either method" when both methods lack a compass point, else the old "not enough evidence on either axis".
- Direct note for a hidden axis that has a mean: "Direct placement has no point on the economic axis (below the evidence floor), so it has no marker." A null mean keeps the old "no score" wording.
- The old compare note "A: not enough evidence on either axis" became "A: no questionnaire point (no evidence on the economic and social axes)". One existing test was updated for it.

## Existing behaviour changed on purpose

- An axis missing from the direct test was "mixed", now "not_compared" (the Python skips such axes). Three existing tests updated (`methods.test.ts`, `resultsMethods.test.ts`).
- A one-axis plot (one hidden, one with a point) still draws the band for the axis with a point, labelled "not enough evidence" for the hidden one.

## Tests

New: `tests/ui/resultFileFloor.test.ts` (6), `tests/ui/floorUi.test.ts` (19), one golden test that all four agreement states are covered. The aggregate fixture (including "just above the evidence floor"), direct golden floor cases and agreement golden cases pass unchanged against the regenerated fixtures.

Final run: 1139 passed, 2 skipped, typecheck and build green.

## Open item

Resolved: `direct_prompt_fixture.json` was regenerated on the coordinator's say-so (commit aad5748). The diff changed `data_version` 2 to 3 and the floor outcomes of the two scripted runs (thin reasons became not enough evidence, `not_enough_evidence` true). No prompt text changed.

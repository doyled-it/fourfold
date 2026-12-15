# core: plot-cli (doyled-it/fourfold#12)

Branch `feat/plot-cli`, based on `feat/scoring` (PR #26, not merged). The lead retargets the PR. Pushed, no PR opened.

## What was built

- `fourfold score FILE|URL|-` in `fourfold/cli.py`: extract, fit to the model's context (`max_chars_for`, `needs_summary`, `summarize_to_digest` with `backend.complete_text`), `make_backend`, `score_document`. Options as briefed: `--endpoint`, `--model` (env `FOURFOLD_ENDPOINT`, `FOURFOLD_MODEL`, shown in `--help`), `--harness`, `--api-key-env`, `--runs`, `--tests`, `--batch-size`, `--seed`, `--max-chars`, `--extractor`, `-o/--output`, `--plot`, `--quiet`.
- `fourfold plot RESULT.json...` with `-o/--output` (default `./fourfold.png`, `.svg` by extension) and `--test compass|sapply`. The old `--save-path` option and the collection format are gone.
- `fourfold/plot/` reworked: `results.py` (`load_result`, `PlotError`), `palette.py`, `plot.py` (`build_figure`, `save_figure`, `plot_results`, `plot_files`). The old `plot_results(economic, social, names, ...)` is deleted.
- `scripts/build_samples.py` builds `tests/data/sample-*.json` from a fake backend, `docs/img/sample-plot.png` and `docs/img/review/*.png`.
- README usage section, with the exact options and the sample image.

## Behaviour worth knowing

- Output: JSON to stdout when stdout is not a TTY and no `-o`; in a TTY it writes `<name>.fourfold.json` in the cwd (name from the file stem, URL path stem or host, `stdin`) and says so on stderr. `--plot` writes the plot as well. Stdin sets `source` to null.
- Progress is on stderr only: a rich status spinner in a terminal, plain lines (one per batch) when stderr is not a terminal. `--quiet` silences all of it, including the "Wrote" line.
- Errors (`ExtractionError`, `BackendError`, `PlotError`, `ValueError`, `OSError`) print one line `error: ...` on stderr and exit 1. Text goes through `redact` with the value of `--api-key-env`, whitespace is collapsed to one line. `--runs`, `--batch-size` and `--tests` are checked before any file is read or model called.
- `--harness` with `--endpoint` and similar conflicts come from `make_backend` unchanged.
- `plot` rejects: unreadable file, invalid JSON, non-object JSON, JSON without `"schema"` (this covers the old collection format, with a message that names `fourfold score`), an unknown schema, a truncated result, and a result with no tests. `--test sapply` on a result without sapply is an error that says how to fix it.

## Plot design

- Quadrant colours are `palette.json` values (the source hues at alpha over white). `palette.py` is a copy; `test_palette_matches_brand_json` pins it to the JSON, including alpha, background and source hues.
- 8x6 in at 150 dpi, a 4.2 in square with axes -10 to 10, ticks every 5, labels Authority, Liberty, Left, Right. Legend to the right, caption at the bottom (also written as the PNG/SVG `Description` metadata, the alt-text line): tool and test name, model, runs, seed, how to read spread, and a hollow/dashed note only when a result is flagged.
- Point = mean. Faint per-run markers (alpha 0.35). Spread = an ellipse plus a cross of one sample standard deviation per axis.
- Flagged (test or any axis `low_confidence`): hollow marker, dashed ellipse, and "(low confidence)" in the legend. If only one axis is flagged, only that cross arm is dashed; the ellipse and marker are dashed and hollow. A flag from too few runs alone dashes both arms.
- One run: no spread, no run points, "(single run, low confidence)" in the legend (scoring flags one run as low confidence).
- Several files: Okabe-Ito colours and distinct markers (circle, square, triangle, diamond, and so on, seven styles before repeating). Colour is never the only cue.
- Side bar: the SapplyValues progressive axis, drawn whenever any result has sapply (Progressive up, Conservative down), same marker, same spread and flagged styling, results spread across the bar horizontally so they do not overlap. Results without sapply are left out of the bar.
- Decision, second panel: I did not add a second sapply economic/social panel. At 8x6 it would halve the main square, and the sapply economic/social scores are on the same scale, so `--test sapply` gives that plot with the same code at full size. Two plots from one command is a small follow-up if the lead wants it.
- Long names are cut to 22 characters in the legend, with the low-confidence note on a second line so it cannot be cut off.

## Public interfaces

- `fourfold.plot.load_result(path) -> DocumentResult`, `PlotError`
- `fourfold.plot.build_figure(results, labels=None, test="compass") -> Figure` (artists carry gids: `quadrant`, `spread-ellipse`, `spread-bar`, `run-points`, `mean-point`, `progressive-point`, `progressive-bar`, `caption`)
- `fourfold.plot.plot_results(results, labels, output, test)`, `plot_files(paths, output, test)`, `save_figure(fig, output)`
- `tests/fakes.py`: `FakeBackend(respond, model, text)` on `BackendBase`, reusable by later issues.

## Evidence

Red: `tests/test_plot_results.py` and `tests/test_plot_figure.py` failed at collection (`ModuleNotFoundError: fourfold.plot.palette`, then `ImportError` for `AxisResult`, an import path I had wrong in the plot module); `tests/test_cli.py` failed at collection until `cli.py` imported the new modules. One test failed on its own helper (it set the test-level flag for a single flagged axis); I changed the helper, then the plot so axis flags decide the dashing. Two CLI error tests failed because a progress line shared stderr with the error; they now pass `--quiet`.

Green, final run: `uv run pytest --cov fourfold`: 248 passed, coverage 95% (`plot/plot.py` 98%, `plot/results.py` 100%, `cli.py` 91%). `uv run ruff check .` clean, `uv run ruff format --check .` clean. No em dashes in the new files.

I looked at all the generated images (confident, low confidence, three with sapply). The first render cut the legend off at the right edge and lost "low confidence"; I narrowed the square, widened the legend column and moved the note to its own line.

## Review images for the G gate

In `docs/img/review/`: `confident.png` (3 runs, solid, small ellipse), `low-confidence.png` (hollow, dashed, sparse answers), `three-with-sapply.png` (confident, auth-left and low-confidence together, with the progressive bar), plus `sapply-main.png` (`--test sapply`). All come from the fake backend, so the positions mean nothing.

## Notes for the lead

- No new dependencies (matplotlib was already there). `matplotlib.use("Agg")` is set in `plot.py`, so importing the package selects the non-interactive backend.
- `fourfold/__main__.py` is untouched. `assets/example-plot.png` (old style) still heads the README; swap it for `docs/img/sample-plot.png` when you want.
- `data/sapply-outputs/` (old collection files) is no longer read by the CLI or the plot (only the golden build and its test use it).
- Thin-evidence reality from the scoring report: most real documents will draw hollow, dashed points. That is the intended honesty, but it will be the common look.

## Schema 2 update

Merged `origin/feat/scoring` (no conflicts) and moved score and plot to result schema 2. Nothing under `fourfold/scoring` or `fourfold/data` was touched.

- **Loading.** `load_result` takes only schema 2. Schema 1 and anything newer is a `PlotError`; an older schema says to re-run `fourfold score`. A result with every axis null is valid and loads. The axis check (economic and social, plus progressive for sapply) stays.
- **Point rule.** `fourfold.plot.has_point(result, test)` is true only when both plotted axes have a mean. A file without one gets a legend line "(not enough evidence)" with no marker. `plot_results` and `plot_files` now return the labels of such files, and `fourfold plot` prints one stderr line for each. If no file has a point, `build_figure` raises `PlotError` and the CLI exits 1 without writing an image. In `fourfold score --plot` the same case writes the JSON, prints "Not plotted: ..." and exits 0, since the scoring itself succeeded.
- **Thin axes.** An axis is thin when `thin` is true or `evidence_share` is below the data file's `confidence.min_evidence_share` (read through `load_data()`). It draws the result's `range` as a dashed bar with end caps (horizontal for economic, vertical for social) in the file's colour, with the hollow marker. The other axis keeps its sd arm. The ellipse is drawn only when neither axis is thin. A legend entry reads "Dashed bar: range shows the plausible span when evidence is thin", and the caption repeats it. An axis with a range of null is simply not drawn.
- **Per-run points** skip runs where either axis is null.
- **Side bar.** A null progressive axis shows a muted rotated "not enough evidence" label at the file's slot and no marker. A thin one shows its range as a lighter band (alpha 0.25) behind a hollow marker, with no sd bar.
- **CLI.** `score` prints a table on stderr (test, axis, score or "not enough evidence", range, evidence share with "thin"), unless `--quiet`. The existing options are unchanged; `--hide` from the scoring branch is not exposed (not in this brief).
- **Colours** still come from `palette.py`, which `test_palette_matches_brand_json` pins to `assets/brand/palette.json`.
- **Fixtures.** `tests/fakes.py` now emits schema 2 items (basis, quote, answer) and exports `DOC` and `QUOTE`; score `DOC` with it so quotes verify. A `respond` of `"not_stated"` gives a not_addressed item. `scripts/build_samples.py` builds five sample results in `tests/data/` (confident, auth-left, low-confidence, thin, no-evidence) from the fake backend, with no network.
- **README.** Header image swapped to `docs/img/sample-plot.png`; usage describes thin, null and low-confidence drawing.

Images, all from the fake backend (positions mean nothing): `docs/img/sample-plot.png`, and in `docs/img/review/`: `confident.png`, `low-confidence.png` (thin on every axis, both ranges drawn), `three-with-sapply.png`, `thin-range.png` (a thin economic axis with its range bar, a thin progressive band, and a file with null social and progressive axes), `sapply-main.png`.

Known rough edge: on the side bar a "not enough evidence" label sits close to a neighbouring file's band when three or more files share the bar. The legend names which file it is.

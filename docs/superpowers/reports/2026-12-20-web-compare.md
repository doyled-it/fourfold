# Web compare (issue #17)

Branch `doyled-it/web-compare`, stacked on web-single. All code is under `web/`.

## What was built

A Compare tab next to a new Score tab. Up to 8 named sets live in memory only (no storage, no network; a static test guards the compare sources). A set is `{name, result}` with a schema 2 result.

- Add from result files (several at once, through `parseResultFile`), or with "Add to comparison" on the Score results. A malformed file shows `file.json: message` and leaves the state unchanged. The 9th add is refused with a message and the button is disabled.
- Names: trimmed, whitespace collapsed, at most 40 characters, editable, duplicates get " (2)", " (3)". Default is the file name, else the document name.
- One compass plot per test (tabs like the single view). Colour, marker shape (circle, square, diamond, triangle, down triangle, plus, pentagon, hexagon) and a direct text label identify each set. Thin axes: hollow marker and dashed bar. Null axes: no marker and a labelled band (compass) or a labelled row in a strip (Sapply progressive).
- The legend buttons carry `aria-pressed` and hide or show a set. Hidden sets stay in the tables.
- Tables of axes by set use `formatScore`, the single view status wording and "not enough evidence".
- "Download SVG" saves a standalone light-background SVG with legend, no `href`, `url(`, `<image` or `<script`, well formed (checked with xmllint).
- Compare is a lazy chunk (8.0 KB gzip). Initial JS went from 29.9 KB to 32.4 KB gzip (store, tabs, add button).
- Series palette: `web/src/ui/series.json`, one source for TS and the generated CSS variables. Each colour is at least 3:1 against the plot background and all four quadrant tints in light and dark (asserted in a test).
- Plot code is shared: `plot.ts` exports the frame and helpers and `comparePlot.ts` builds on `plotModel`. The single view output is unchanged and its tests pass.

## Deviations

- The progressive strip sits horizontally under the square in Compare (the single view has it vertical beside the square), so every label stays horizontal and readable at 390 px.
- The series palette is not derived from the quadrant hues (those are pale tints). It is a separate categorical set checked for contrast against those tints.
- Label collisions are handled by greedy placement over 6 rings and 16 angles with leader lines, so very crowded points are labelled away from their marker with a leader.

## Verification

- `cd web && npm test`: 47 files passed, 711 tests passed, 2 skipped (the live Ollama file). New: compareStore 17, comparePlot 21, compareRender 13, compare 26, views 6, plus additions to results, app and static tests.
- `npm run typecheck` clean (browser and Worker projects). `npm run build` clean.
- Browser checks with Playwright against `npm run serve` (wrangler dev, port 8787). The page had no horizontal scroll at 390 or 1280 px with 2, 5 and 8 sets. Interactive targets measured at least 44 px high at 390 px. The compare chunk loaded only after the Compare tab was opened. No storage keys were created.

## Defects found on screen and fixed

1. The compare plot lacked the Authority, Liberty, Left and Right side labels. Added (with a test).
2. A float rounding error in label placement (-1e-11 treated as a collision) pushed most labels away from their markers with long leaders. Fixed with a tolerance (with a test).
3. On a phone each set card was tall, so 8 sets pushed the plot far down. Cards are one row each below 600 px. The table status column was clipped; it now wraps.
4. The exported SVG had a rounded border line cutting through the legend. Removed.

## Screenshots (`docs/superpowers/reports/screens/web-compare/`)

Names are `<desktop|phone>-<light|dark>-<N>sets.png` (full page) and `...-plot.png` (the plot only).

- desktop 2 sets, light and dark: set list on the left, plot and legend on the right. Circle and square markers with direct labels, dashed bars on the thin social axis. Good in both themes.
- desktop 8 sets, light and dark: all 8 labels legible and no label on another label. The cluster around the centre (set1, set5, set7, set8, set6) is the tightest; leaders are short. Legend wraps to two rows, tables are 8 rows each.
- phone 2, 5 and 8 sets, light and dark: single column, one-row set cards, plot full width with small but legible labels, legend as a two column grid of 44 px buttons, tables fit without horizontal scroll (status text wraps).
- `*-sapply-8sets-2hidden-figure.png`: SapplyValues tab with set3 and set5 hidden. Hidden legend buttons show dashed border, strikethrough and an eye-off icon and their markers are gone. The progressive axis is null in the fixtures, so the strip shows no points and lists "setN: not enough evidence" rows.
- `desktop-light-focus-legend-toggle.png`: keyboard focus ring visible on the legend button, Space hides set2.
- `desktop-light-bad-file.png`: a schema 1 file produces "bad.json: This file uses result schema 1. This page reads schema 2 only." and the good file is still added.
- `desktop-light-score-add-button.png`: the Add to comparison button next to Download result.
- `export-sapply-8sets.svg` and its rendered PNG: the standalone export with the baked legend.

Not covered on screen: a non-null progressive axis in the strip (the fixtures have none; the model has unit tests for it).

## Review round 1

- The SVG export now strips characters XML 1.0 forbids (C0 controls except tab, LF and CR, lone surrogates, U+FFFE, U+FFFF) in `escapeXml`, so text and attribute values from result files cannot make the file malformed. Tests cover set names, the test name and the aria label.
- The Add to comparison button and its "full" note now follow the store through `subscribe`. The app keeps one subscription for the shown results and drops it before every redraw, so listeners do not pile up. Tests: fill to 8, remove one, the button is enabled and the note is empty; a count of live listeners stays at 1 across redraws.
- Phone button pairs: the shared `.pair` class (same as web-single) puts two related buttons on one row below 640 px, equal columns, label wrapping inside the button. Applied to Add to comparison with Download result, See an example with Load a result file, and Check key with Forget my key. The Compare tab has no adjacent button pair (Add result files sits beside a count, Download SVG beside text, Remove beside the name field).
- Measured in Chromium at 390, 360 and 320 px, light and dark: every pair shares one top, no horizontal scroll. Screenshots: `phone-<light|dark>-score-buttons.png` and `phone-<light|dark>-compare-buttons.png`.

## Gates (lead's record, 2026-12-20)

- D: approved by the owner on 2026-12-20, as proposed (relayed by level 1).
- R: independent review by Opus 4.8 (medium effort, prepared diff package, no key handling or network in this change). Two findings, both fixed: crafted result-file strings could make the exported SVG not well formed (XML-illegal characters now stripped in `escapeXml`, valid astral characters kept); the Score tab "Add to comparison" button stayed disabled after a set was removed (now follows the store, no leaked listeners). The review found no injection route: DOM text and attributes use `textContent`/`setAttribute`, the store is memory only, the export is a local Blob. Scoped re-review of the fix commit (Sonnet 5.5): no findings.
- S: screens at 390 and 1280 px, light and dark, 2 and 8 sets (recaptured after the rebase onto web-single so the dark quadrant tints are current), plus phone shots of the button pairs; no horizontal scroll at 390, 360 or 320 px, button pairs share one row. Screens with only a light variant (focus ring, bad file, add button) and the sapply light and export shots predate the rebase and show no dark quadrants. Not covered on screen: a non-null progressive axis in the strip (unit tested only).
- Final checks on the pushed head: `cd web && npm test` 717 passed, 2 skipped; `npm run typecheck` clean; `npm run build` clean (initial JS 32.5 KB gzip, Compare chunk about 8 KB gzip).
- U and M: open (owner and level 1). Stacked on web-single (PR #33): merge #33 first.

## Owner change in this PR (theme toggle)

The theme toggle shows no text, only the symbol of the current theme (sun in light mode, moon in dark mode), with an `aria-label` and `title` naming the switch ("Switch to dark theme" or "Switch to light theme"). The button is 52 x 44 px. Test first (red, then green) in `web/tests/ui/theme.test.ts`. All web-single and web-compare screens were recaptured and the 320 px, 390 px light and dark and 1280 px light shots inspected. Final checks: 717 tests passed, typecheck and build clean.

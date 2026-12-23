# Example gallery: screen gate (S), all 12 texts

Date: 2026-12-23 (retaken after the last four texts were scored, and again after the rebase on the evidence floor, #55). Built site (`npm run build`, served from `web/dist`), driven with Playwright at 1280 and 390 px wide, light and dark (`prefers-color-scheme`). Screenshots are in `screens/example-gallery/`. All 12 texts are scored. The Zionism pair is Winston (JNS, for) against Beinart (NYT, against); the campus pair is Lukianoff and Haidt (Atlantic, for) against the Emory Wheel editorial (against). The Berman NYT piece could not be saved and was swapped for Winston with the owner's approval. The copyright shot now picks Winston, and the third compare set is the Emory Wheel editorial.

## Flow run in each of the four conditions

1. Open the page, press "See an example": the gallery lists the classics, then each topic as an opposing pair (`gallery-*.png`).
2. Pick Mill, On Liberty (public domain): the "Stored example" banner shows title, author, outlet, date, model and scoring date, with a link to the source (`example-public-*.png`). Add to comparison.
3. Pick Reason, billionaire tax (copyright): the banner adds the notice that only scores and short quotes are kept (`example-copyright-*.png`). Add to comparison.
4. Pick Burke and add it. Open the Compare tab with three sets (`compare-closed-*.png`), then select the first marker (`compare-open-*.png`).

## Checks

| Check | Result |
| --- | --- |
| Console errors or page errors, all four conditions | none |
| Horizontal overflow at 390 px | none (`scrollWidth` equals the viewport) |
| Focus after a pick | lands on the Results heading (the reviewer's nit about lost focus did not reproduce) |
| Compare, marker open: tag against label | the "thin evidence" tag and the set label no longer overlap |
| Compare, marker open: hint | reads "Select it again, press Escape or select empty space to close." |
| Set names from examples | "Mill: On Liberty", "Reason: Billionaire tax", "Burke: Reflections on France" (labels on the plot are clipped by the plot to about 14 characters, as before) |
| Dark mode | banner, notice, gallery cards and compare plot all keep contrast; no light-only colours seen |

## What the compare check found earlier (before the fixes)

Three defects on the demo path, reproduced at both widths: the thin-evidence tag drew over the set name when a marker was open, the "Select a marker to see its runs" hint stayed on screen while one was open, and the demo's long source string was cut. The first two are fixed test first (`docs/superpowers/reports/2026-12-22-gallery-compare-fixes.md`). The third went away with the short example names. The owner's "break" after opening the demo was not reproduced as a crash: no console error, no NaN in the SVG in any condition tried.

## Where the last four texts landed (economic, social, -10 to 10, questionnaire)

Winston (-1.1, -1.9), Beinart (-7.2, -6.9), Lukianoff and Haidt (-5.3, -5.7), Emory Wheel editorial (-5.4, -6.0). Scoring read cleaned copies of the Wayback prints (page banners, "N of M" counters, URL lines, player text and date stamps removed in a scratch folder outside the repo, then start and end markers). The Atlantic print lost a few characters at page tops, so about 44,000 of the article's characters were scored.

## After the evidence floor (rebased on main 17830f6, 2026-12-23)

The branch was rebased on main with the evidence floor (#57). The stored results were re-derived with no re-scoring and no API spend: `scripts/gallery/rederive.py` reads each file through the same code the CLI and site use and writes back only `not_enough_evidence`, `low_confidence`, the reasons and the quadrant in `index.json`. I compared every file before and after with those fields removed: no mean, run, range or quote changed. Nine of the twelve files and the index changed; Mussolini, Bakunin, Bastiat and Marx and Engels did not (they were left byte-identical).

Pass/fail anchors: Mussolini, Bakunin and Bastiat still place on both axes (`scripts/evidence_floor_check.py` on the re-derived files: "anchors losing a compass axis: 0").

Six of the twelve texts now have no point on at least one questionnaire axis (Burke economic; Reason and The Hill social; Winston and The Atlantic both; Beinart economic), so the picker shows an empty dashed swatch for them. The Atlantic "Coddling" essay, the owner's example, is hidden on both questionnaire axes (8% and 14%) and on direct economic (1 of 279 passages).

All 20 shots in `screens/example-gallery/` were retaken at 1280 and 390 px, light and dark, from the built site, and I opened the four listed here:

| Shot | What it shows |
| --- | --- |
| `gallery-1280-dark.png` | Six cards with an empty swatch (no quadrant), six with a quadrant swatch. |
| `example-copyright-1280-light.png` (Reason) | No band for the social axis (dropped, see below); the direct marker is still drawn, "No questionnaire point (social axis below the evidence floor); direct placement still has a point", grey "below floor" cell, footnote under the methods table, agreement "Not compared" on social. |
| `compare-closed-1280-light.png` (Mill, Reason, Burke) | Hidden sets get no mark at all (no band, no label); the legend chip says "no point from either method" for Burke, tables fit with Status visible, "below floor" on one line, footnote, "Not compared" in the agreement list. |
| `compare-open-390-dark.png` | Cards layout, no horizontal overflow, footnote and agreement readable. |

Checks on all four conditions: no console or page errors, no horizontal overflow at 390 px (scrollWidth equals the viewport), no "NaN" in the page. Not opened one by one: the remaining 16 shots; their pages passed the same three checks.

## One-axis bands dropped (owner decision 2026-12-23)

A set with a point on only one axis used to draw a faint band across the plot with a label such as "Burke: Refl...: no economic evidence". The owner found it crowded the plot, so the band is gone from the single result view, the compare view and the SVG export (the CLI plot never had one). A one-axis set now has no mark. Its known axis stays in the tables, and the notes and the legend chip still say why there is no point ("Burke: Reflections on France: no questionnaire point (economic axis below the evidence floor)", chip "no point (...)" or "no point from either method").

All 20 shots were retaken at 1280 and 390 px, light and dark, from the rebuilt site. I opened `compare-open-1280-light.png`, `compare-closed-390-dark.png` and `example-copyright-1280-light.png`: no band or band label, chips and notes read correctly, tables and footnote unchanged. Checks on all four conditions: no console or page errors, no horizontal overflow at 390 px, no "NaN", and zero `.cmp-band` or `.plot-band` elements in the page.

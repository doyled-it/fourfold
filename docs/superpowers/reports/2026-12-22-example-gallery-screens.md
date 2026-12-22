# Example gallery: screen gate (S), draft with 8 of 12 texts

Date: 2026-12-22. Built site (`npm run build`, served from `web/dist`), driven with Playwright at 1280 and 390 px wide, light and dark (`prefers-color-scheme`). Screenshots are in `screens/example-gallery/`. Four texts (Berman, Beinart, Atlantic, Emory Wheel) are not scored yet because their pages block scripts and the owner is saving them by hand. The gallery and compare shots will be retaken when all 12 are in.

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

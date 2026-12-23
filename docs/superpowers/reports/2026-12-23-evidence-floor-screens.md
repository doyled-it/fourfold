# Evidence floor (fourfold#55): screen report (gate S)

Built site from this branch (`node build.mjs`), served locally, loaded the stored gallery results for The Atlantic's "Coddling of the American Mind" (hidden axes) and Bastiat's "The Law" (pass/fail anchor, all axes shown) through the site's own result-file reader. The CLI plot came from `fourfold plot` on the same two files. No new scoring, no API spend.

Screens are in `docs/superpowers/reports/screens/evidence-floor/`:

| Screen | 1280 light | 1280 dark | 390 light | 390 dark |
|---|---|---|---|---|
| Single result, hidden axes (Coddling) | `single-1280-light.png` | `single-1280-dark.png` | `single-390-light.png` | `single-390-dark.png` |
| Compare view, one hidden-axis set (Coddling) next to Bastiat | `compare-1280-light.png` | `compare-1280-dark.png` | `compare-390-light.png` | `compare-390-dark.png` |

CLI plot: `cli-plot-compass.png` (with `--runs`), `cli-plot-sapply.png`.

I opened the retaken light 1280, dark 1280 and light 390 single screens (before the range fix, the first set), the light 1280 and dark 390 compare screens and the CLI compass plot. The other four are the same layouts in the other theme or width; I did not open each one separately.

## What I checked and found

Single result, Coddling:

- The plot draws no marker. The centre reads "No questionnaire point". Below the legend, two notes say which axes are hidden and that direct placement has no point on economic.
- The Methods table keeps the numbers (-5.3 and -5.7 questionnaire, -2.0 direct) in grey with "below the evidence floor" under each, and the evidence share (8%, 14%, "1 of 279 passages") beneath. Direct social (-0.2, range -1.1 to 0.7, 64 of 279) stays in normal ink because it has enough passages.
- Agreement reads "Not compared" with "One method has no point on this axis." for both axes. Before this change it read "Mixed".
- The "Read this result with care" box uses the new wording ("Only 8% of the propositions have a stated or implied basis (the minimum is 20%), so it has no score").
- The per-run table greys all run values and the Mean cell. The "Scores by axis" table shows Status "Not enough evidence".
- Dark theme matches light. The grey text contrast measured as rgb(77, 83, 92) on a light background; I did not measure the dark-theme grey.
- 390 px: tables become stacked cards, the grey label wraps under the number, nothing overflows the viewport.

Compare view:

- Coddling has no marker. Its legend chip reads "no point from either method". Bastiat's questionnaire and direct markers, and the line joining them, are drawn as before.
- Notes under the legend say which method and axis is hidden for each set, and name Bastiat's thin axes (38% and 28%).
- The tables grey the hidden points and keep their ranges, shares and runs. Agreement by text: Coddling "Not compared" on both axes, Bastiat "Agree" on both.
- 390 px: stacked cards, all readable.

CLI plot:

- Coddling has no marker and is named in the legend: "not enough evidence: economic and social". The command also prints that on the terminal. The progressive side strip shows "not enough evidence" for it. Bastiat is unchanged.

## Findings, first pass

1. Fixed: the sentence under the agreement row said "a method has no score, or a score of exactly zero". A hidden axis still has a score, only no point. It now says "no point" (Python and TypeScript).
2. Fixed: the Methods table dropped the range line for a hidden axis, while the axis and compare tables kept it. It now shows the grey range too. (An early draft of this report wrongly said the Range cells in the axis tables were not grey. The computed colour is rgb(77, 83, 92), the same as the Point cell.)
3. The centre message "No questionnaire point" overlapped the "-5" and "5" tick labels.
4. The compare tables at 1280 were wider than their wrapper and clipped the Status column.

## Owner review round: three cosmetic fixes (all fixed, screens retaken)

1. Plot message off the tick numbers. The message now sits 14 viewBox units above the centre line (y 186 instead of 200), in the clear band above the horizontal axis, and the tick numbers sit below it. I measured the message's bounding box against every `.plot-tick` in the browser at 1280: no overlap. It applies to "No questionnaire point" and to "Not enough evidence on either axis", which share the code. The compare plot has no centre message (it uses legend chips and notes), so there was nothing to move there. The "bastiat-the-law" mark label touching the "-5" tick on the compare plot is the label of a real marker, not this message. It was already like that on main and I left it.
2. Compare tables fit at 1280. Main has the same clipping: with the same two sets, main's tables are 815 px and 804 px wide in a 738 px wrapper, so the Status column was already cut off there (this branch had made it 18 px worse with the longer label). Fix: 6 px side padding instead of 12 px on compare table cells, Runs minimum width 6.5rem (was 9rem), Status minimum 7rem (was 8rem), and the label no longer wraps. Both tables now measure 738 px in a 738 px wrapper, so nothing scrolls or clips at 1280. At 390 px the tables are stacked cards and the page has no horizontal overflow (page width 390, wrapper 340).
3. Shorter label. Table cells now read "below floor" on one line (it was "below the evidence floor", up to four lines in a narrow Point column). The full phrase is the cell's `title`, and a footnote under the tables says what it means: "Below floor: this axis has less evidence than the minimum (20% of the propositions for the questionnaire, 8 passages for direct placement), so it has no point on the plot. Its numbers are kept for reference." The footnote takes its numbers from the data file and shows only when an axis is hidden (single result and compare view). The prose notes elsewhere (plot notes, risk box) keep the full phrase because they are not in narrow cells.

In the layout with direct placement the footnote sits directly under the Methods table (the first table that uses the short label), once; without direct placement it sits under the axis table. Screens retaken after this round: all four single-result screens and all four compare screens (the single-result ones a second time after the footnote moved). The CLI plot is unchanged by this round.

Tests added or changed first and watched fail: plot message position (two tests), the label text and title, and the footnote on the test panel (shown, and absent when no axis is hidden) and on the compare view.

## Review of this round (Sonnet, as the owner asked)

No blockers. Four minor points. Fixed: the footnote now sits under the Methods table in the direct layout (it was far below the labels), and tests were added for a hidden direct axis alone, for the direct layout with nothing hidden, and for the compare view with nothing hidden. Not changed: the footnote still shows when the toggle hides the only method that has a hidden axis (the data has the case, so the note is not wrong), and the footnote is not linked to the labels with `aria-describedby` (the visible text "below floor" and the footnote are plain text, so the meaning does not depend on hover). The reviewer also asked for screenshots at both widths to confirm the layout, which are the ones above.

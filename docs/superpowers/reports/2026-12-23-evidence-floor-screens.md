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

## Findings

1. Fixed: the sentence under the agreement row said "a method has no score, or a score of exactly zero". A hidden axis still has a score, only no point. Changed to "no point" in Python and TypeScript (commit after this report was drafted).
2. Fixed: the Methods table dropped the range line for a hidden axis, while the axis tables and the compare tables kept it (the Opus review found the same gap, review round 1). The Methods table now shows the grey range too ("-5.3, below the evidence floor, range -10.0 to 0.8, evidence 8%"). The single-result screens were retaken after the fix. First draft of this report wrongly said the Range cells in the axis tables were not grey; the computed colour is rgb(77, 83, 92), the same grey as the Point cell, the difference is only hard to see at this scale. Spread and Evidence share stay in normal ink on purpose: they describe the evidence, they are not the number that lost its point.
3. Minor, not fixed: the centre message "No questionnaire point" overlaps the "-5" and "5" tick labels on the single plot, and the "bastiat-the-law" label touches the "-5" tick on the compare plot. The compare label overlap is old behaviour; the single-plot message is new and sits on the axis crossing.
4. Observation: the compare tables are wider than their wrapper at 1280 (833 px against 738 px) and scroll sideways inside it, so the Status column is clipped until scrolled. I did not check whether main behaves the same, so I am not calling this new.

Finding 3 goes to level 1 with the PR so the owner can say whether they matter for U.

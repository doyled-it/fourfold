# Compare view fixes (fourfold #52)

## 1. Thin-evidence tag drew over the set name label
Test: `keeps a set's name label clear of its thin-evidence tags` (tests/ui/comparePlot.test.ts), a set with a thin social axis at 26%.

Failing output:
`AssertionError: label {"x":228.2,"y":242.6,"w":134.5,"h":18} vs tag {"x":242.4,"y":231.6,"w":151.9,"h":32}: expected true to be false`

Fix: `compareModel` now reserves each set's cloud and direct tag rectangles (new `tagRect`, same `textWidth` estimate as the labels) in `taken` before labels are placed. Passing: comparePlot.test.ts 25 of 25.

## 2. Hint stayed on "Select a marker..." while a set was open
Test: `tells people how to close an open set, then returns to the normal hint` (tests/ui/compare.test.ts).

Failing output: `expected 'Select a marker to see its runs' to be 'Select it again, press Escape or select empty space to close.'`

Fix: `mountCompare` keeps a reference to the hint paragraph and sets `COMPARE_HINT_OPEN` while a set is open, the normal (runs or methods) hint when closed. The methods variant uses the same open wording. Passing.

## 3. Long set name clipped
No code change. `defaultSetName` already caps at 40 characters and the plot label uses `shorten`; no bug found, so the plot is untouched.

## Results
- `npm test`: 61 files passed, 1 skipped; 1109 tests passed, 2 skipped.
- `npm run typecheck`: clean.
- Built site (`npm run build`, served from `web/dist`): opened the example, Add to comparison, Compare tab, selected the marker. At 1280 px and 390 px the label and the thin-evidence tag do not overlap (bounding boxes checked), and the visible hint reads the new open wording at 1280 px.

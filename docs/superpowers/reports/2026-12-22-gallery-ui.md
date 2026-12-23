# Gallery UI (#52)

Branch `doyled-it/gallery-ui`. Design and mockup were read from the `fourfold-gallery` worktree (they are not on this branch's base).

## What changed

- New `web/src/ui/gallery.ts`: index parsing, grouping (classics, then topics with for before against), the disclosure and panel, loading, empty and retry states.
- `app.ts`: `Deps.loadExample` is replaced by `Deps.fetchText(path)`. Picking an entry fetches `examples/<file>`, opens it through the existing `openResult`, closes the gallery and renders the "Stored example" banner (plus the copyright notice for `license: copyright`). `showResult` clears the banner for score runs and result files. Compare default name is the result's `source`.
- `main.ts` supplies `fetchText`. Removed: `public/example.json`, `scripts/make-example.ts`, the `example` npm script, `tests/ui/example.test.ts`.
- Added a placeholder `public/examples/index.json` (`{"examples": []}`). The gallery shows "No examples are available." until the scorer fills it.
- Styles in `styles.css` (site tokens, 56 px entries, light and dark, one column on phones, two from 900 px).

## Decisions to know

- The Load a result file button sits beside the disclosure, so the `<details>` holds only the summary (styled as the button) and the panel is its sibling, shown while the details is open. Escape closes it from the summary or any entry and returns focus to the summary.
- After a pick, focus goes to the results heading as `showResult` already does; the banner is a `role="status"` region just above it.
- Entry accessible name: title, byline, quadrant in words ("no quadrant" when null).
- Index entries with an unsafe `file` name (not `[A-Za-z0-9._-]+.json`) or a non-http link are dropped or blanked.

## Verification

- `npm test`: 61 files passed, 1120 tests passed, 2 skipped. `npm run typecheck` and `npm run build` clean.
- New `tests/ui/gallery.test.ts` (16 tests) each failed first (feature missing), then passed. `app.test.ts` example tests now go through the gallery.
- Checked by hand in a browser at 1280 and 390 px with a temporary fixture index (removed). Dark mode uses the same tokens but was not screenshotted.

## For the lead

Search README and docs for "See an example", `npm run example` and `example.json`. The empty-results text still says "open the example".

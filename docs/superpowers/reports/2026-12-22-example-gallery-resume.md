# Example gallery: state and how to finish (#52)

PR: https://github.com/doyled-it/fourfold/pull/54 (branch `doyled-it/fourfold-gallery`, CI passing, not merged).

## Done
- Gate D approved by the owner (12-text set, gallery UI as mocked, fake demo removed, compare defects fixed test first).
- Compare fixes, scorer (`scripts/gallery/score.py`), gallery UI, README and changelog, screen gate draft (`2026-12-22-example-gallery-screens.md`), Opus 4.8 review round 1 (no blockers, 3 nits handled). One of the two allowed Opus 4.8 rounds is used.
- 8 texts scored on `claude-haiku-5-5`: Mussolini, Bakunin, Bastiat, Marx and Engels, Mill, Burke, Reason (billionaire tax, against), The Hill by Maureen Kennedy (billionaire tax, for). Spend $1.23 of the $8 cap (ledger at `calibration-out/gallery-ledger.json`, git-ignored; each text costs about $0.04 to $0.23).

## Evidence floor (2026-12-23)
Rebased on main after #57; results re-derived with `scripts/gallery/rederive.py`, no scoring, no spend. Screens retaken (see the screen report). Gates S and U remain; do not merge.

## Left (superseded)
All 12 texts are now scored (2026-12-23). The Berman piece was swapped for Winston (JNS). The steps below are kept as history.
Four texts block scripts. The owner saves them to `/Users/mdoyle/fourfold-gallery-texts/` as `berman-nyt-zionism`, `beinart-nyt-right-to-exist`, `atlantic-coddling`, `emory-wheel-dei-editorial` (`.pdf` or `.txt`). The folder was still empty at 2026-12-22 about 14:00. When they are in:

1. `uv run python scripts/gallery/score.py --dry-run --texts-dir /Users/mdoyle/fourfold-gallery-texts` shows each text's character count. Read the start and end of each in a scratch copy, and add `start_marker` and `end_marker` to its entry in `scripts/gallery/gallery.json` if page furniture leaks in (the PDFs may carry headers and footers).
2. Score only those four, in the parent shell, the key passed by env to that one command and never printed: `FOURFOLD_API_KEY="$(security find-generic-password -a fourfold -s anthropic-api-key -w)" uv run python scripts/gallery/score.py --endpoint https://api.anthropic.com/v1/ --model claude-haiku-5-5 --max-cost 8 --only berman-nyt-zionism,beinart-nyt-right-to-exist,atlantic-coddling,emory-wheel-dei-editorial --texts-dir /Users/mdoyle/fourfold-gallery-texts`. Stop at any billing or limit error, no retries. About $0.15 expected.
3. Check the four new files in `web/public/examples/` for strings over 200 characters (there must be none) and that `index.json` lists all 12.
4. Rebuild the site, retake the `screens/example-gallery/` shots at 390 and 1280 px, light and dark, update the screen report (the gallery should now show the Zionism and campus pairs), run the full checks once, push one commit, confirm CI.
5. Ask level 1 for the owner's U. Do not merge.

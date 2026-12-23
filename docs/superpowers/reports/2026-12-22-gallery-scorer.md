# Gallery scorer (fourfold #52)

`scripts/gallery/score.py` scores the entries in `scripts/gallery/gallery.json` and
writes `<out>/<id>.json` plus `<out>/index.json`. No model or network call was made
while building it; the tests use a fake backend.

## Usage

    FOURFOLD_API_KEY=... uv run python scripts/gallery/score.py \
        --endpoint URL --model NAME --texts-dir ~/scratch/texts --first-only

Run `--dry-run` first: it resolves every text, prints `id | source | chars`
(source is `dir file NAME`, `url` or `pending`) and needs no key and no backend.

Flags: `--endpoint`, `--model`, `--texts-dir`, `--only id,id`, `--runs 3`,
`--chars 50000`, `--seed 20261222`, `--tests compass,sapply`, `--out web/public/examples`,
`--dry-run`, `--first-only`, `--max-cost 8.0`, `--ledger calibration-out/gallery-ledger.json`,
`--price-in 0.10`, `--price-out 0.50`. There is no key flag.

## Behaviour to know

- Text order: `<id>.pdf` (through `extract`), `.txt`, `.md` in `--texts-dir`, then the urls.
  If both fail the entry prints `<id>: text pending` and the run continues.
- Budget: the ledger sum plus this run's measured spend must stay under `--max-cost`,
  and it also stops when that sum plus the largest cost seen (ledger included) would pass it.
  A cap stop exits 0 and prints `stopping: ...`.
- Any exception during an entry stops the whole run with exit 1, writes no result for it,
  and prints the redacted message to stderr. Spend already measured for the failed entry is
  still appended to the ledger so the cap stays honest.
- Copyright entries: quotes and direct sample texts cut to 200 characters; any string over
  240 characters then raises and nothing is written for that entry.
- `index.json` lists only entries whose result file exists, in manifest order. `scored_on`
  is kept for files not rewritten in the run. `--only` still indexes every existing file.
- `calibration-out/` was not git-ignored; it is now.

## Notes for the lead

- `scripts/gallery/gallery.json` was not on this branch (it is in commit b4d639b on
  `doyled-it/fourfold-gallery`). I copied it unchanged into the worktree and did not commit
  it, so merging that branch brings it in without a conflict.
- The brief's example "Reason: Billionaire tax is a bait-and-switch" is 43 characters. The
  40-character cap wins, so that entry becomes `Reason: Billionaire tax is a`. Raise
  `SOURCE_MAX` if you prefer the longer name.
- Source names drop apostrophes and quotes from the title.

## Test output

    uv run pytest tests/test_gallery_score.py -q   -> 26 passed
    uv run pytest -q                               -> 500 passed
    uv run ruff check .                            -> All checks passed
    uv run ruff format --check .                   -> 72 files already formatted

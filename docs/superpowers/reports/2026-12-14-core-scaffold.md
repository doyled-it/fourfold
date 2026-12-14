# core: scaffold (doyled-it/fourfold#8)

Branch `feat/scaffold`. Lead: core epic (level 2). Status: implemented, R pending.

## What changed

- Poetry replaced by uv: PEP 621 `pyproject.toml`, hatchling backend, `uv.lock`, dependency group `dev`.
- Runtime deps are now matplotlib, rich and typer. LangChain, Chroma, nltk, unstructured and dotenv are gone.
- `fourfold/chain/` removed. The score formulas moved unchanged into `fourfold/scoring.py` (`Algorithm`, `calculate_scores`). `propositions.py` is untouched.
- CLI keeps `--version` and `plot`. `upload`, `classify`, `ls`, `rm` and the Chroma store are removed. `score` and the new `plot` come in later issues.
- Tests moved to `tests/` as pytest. Old `fourfold/_tests` (9 failing on a live URL) deleted.
- Recorded-response infrastructure: pytest-recording with `--block-network --record-mode=none` in `addopts`, auth header and key query-param filtering and a cassette directory in `tests/conftest.py`. No cassette exists yet because no provider call exists yet (backends issue adds the first).
- CI: `coverage.yml` uses setup-uv, `uv sync --locked`, ruff check and format check, pytest with coverage.
- Lint: ruff replaces black, isort and flake8 (dev-only, no runtime effect). Rules E4, E7, E9, F, I, UP, line length 90. Assets excluded.

## Pins

`tests/test_scoring.py` re-scores the 13 recorded pfc-llm outputs in `data/sapply-outputs` and requires the stored economic, social and progressive scores. Uniform-answer values for both tests were computed with the old classifier code at commit 1578019 (not guessed).

## Decision: ~/.pfc-llm and PFC_DIR

Dropped, no migration. The directory only held the Chroma database, which the new design does not have ("No collections or database"). The old code also created the directory as an import side effect, which is gone. The README tells upgraders they may delete `~/.pfc-llm`. A future config location (if ever needed) would be a new, XDG-style path chosen by the issue that needs it.

## Evidence

- `uv run pytest --cov fourfold`: 39 passed, 89% coverage, Python 3.14 and 3.12.
- `uv run ruff check .` and `ruff format --check .`: clean.
- `uv build`: sdist and wheel build; `fourfold --version` prints `fourfold CLI v0.1.0`.

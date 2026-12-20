# cli-release report (fourfold v1.0.0, doyled-it/fourfold#13)

Status: release prep on branch `feat/release`. Nothing is published or tagged. PyPI publishing and the `v1.0.0` tag need the owner's approval through level 1.

## What changed

- Version 1.0.0 in `fourfold/__init__.py` (hatch reads it).
- `pyproject.toml`: keywords, classifiers, Changelog and Issues URLs, and a trimmed sdist (the source, tests, scripts, `docs/scoring-data.md`, README, CHANGELOG, LICENSE and lock file; no brand assets, sample data or briefs). The sdist went from 1.66 MB to 362 KB.
- README: the "being rebuilt" note is gone and install now shows `uv tool install git+https://github.com/doyled-it/fourfold`. PyPI install is not documented because nothing is published.
- `CHANGELOG.md` for 1.0.0, including the known limits.

## Evidence

- Full suite: 308 passed; `ruff check` and `ruff format --check` clean.
- Clean-environment install check, run as `env -i HOME=<scratch>` (HOME printed first): `uv build`, then a fresh Python 3.12 venv installed from the wheel only. `fourfold --version` prints `fourfold CLI v1.0.0`. The packaged data file loads. `fourfold plot` on three sample result files (a confident one, a thin one and a no-evidence one) wrote a PNG with exit 0 and named the no-evidence file on stderr. `fourfold score /nonexistent.txt` exits 1 with a one line error.
- The wheel ships `fourfold/data/fourfold-data.json` and `golden.json` (the wheel is 64 KB).

## Gates

- R: the whole-feature review by Opus 4.8 at high effort, below. Passed after fixes.
- M: merged and released. The merge is level 1's; the release (tag, GitHub release, PyPI) waits for the owner.
- U: owner approval of the release.

## Final whole-feature review (Opus 4.8, high effort)

No blockers. One major and four minors, all fixed on this branch:

1. Major, SSRF in `fourfold/extract/__init__.py`: a URL redirect could lead to an internal address such as the cloud metadata service. Redirects are now followed by hand (at most 5, scheme checked on every hop). The address the user typed is fetched as typed, so a local server still works. A redirect to a loopback, private or link-local host is refused unless the typed address was itself internal, and a link-local address (metadata) is never followed, even from a typed local address. Hostnames are resolved to check them. Seven new tests cover internal redirects, a name that resolves internally, a public redirect, a typed local address, the metadata case and a redirect loop.
2. Minor: dead pfc-llm code (`fourfold/utils/log.py` and `progress.py`, with their tests) removed.
3. Minor: `golden.json` (152 KB test fixture) no longer ships in the wheel; it stays in the repo at the path the docs name.
4. Minor: README documents the `FOURFOLD_API_KEY` fallback and that `OPENAI_API_KEY` goes only to api.openai.com, and the redirect rule above.
5. Minor: the data file validator rejects an axis with no non-zero proposition weight (one test).

After the fixes: 314 tests pass, ruff clean, wheel rebuilt without `golden.json` and `utils`. The reviewer found no problems in key handling, the harness subprocess, the seams between the data file, docs, golden and result schema, or the end-to-end failure paths.

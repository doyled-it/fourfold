# fourfold

<p align="center">
  <img src="docs/img/sample-plot.png" alt="Sample plot: one result in the Libertarian Right quadrant with a one standard deviation ellipse, and a progressive axis side bar" height="300px">
</p>

fourfold (formerly pfc-llm) scores a document's political position on the Political Compass and SapplyValues by asking a language model to answer each proposition as the document's author would.

<a href="https://codecov.io/gh/doyled-it/fourfold" target="_blank">
    <img src="https://codecov.io/gh/doyled-it/fourfold/branch/main/graph/badge.svg" alt="Code Cov Percentage">
</a>

## Installation

fourfold needs Python 3.12 or newer and uses [uv](https://docs.astral.sh/uv/). Install the command straight from GitHub:

```shell
uv tool install git+https://github.com/doyled-it/fourfold
fourfold --help
```

Or work from a checkout:

```shell
uv sync
uv run fourfold --help
```

## Usage

```shell
fourfold --version
fourfold score FILE|URL|- [--endpoint URL] [--model NAME] [--harness claude|codex]
               [--api-key-env VAR] [--runs 1-7] [--tests compass,sapply]
               [--batch-size N] [--seed N] [--max-chars N] [--extractor auto|docling]
               [-o RESULT.json] [--plot PLOT.png] [--quiet]
fourfold plot RESULT.json [RESULT.json ...] [-o fourfold.png] [--test compass|sapply]
```

`score` reads a document (a file, an http(s) URL, or `-` for stdin), asks the model every proposition `--runs` times in shuffled order, and writes one JSON result. The backend is any OpenAI-compatible endpoint (`--endpoint` and `--model`, with the key read from the variable named by `--api-key-env`, or from `FOURFOLD_API_KEY`; `OPENAI_API_KEY` is used only when the endpoint is api.openai.com, so it is never sent to another host) or a local agent CLI (`--harness claude` or `--harness codex`). `FOURFOLD_ENDPOINT` and `FOURFOLD_MODEL` set the defaults for `--endpoint` and `--model`. A URL is fetched as typed (so a local server works), but a redirect to a loopback, private or link-local address is refused, and the cloud metadata address is never followed. Text longer than the model can take (`--max-chars` overrides the guess) is condensed first.

The JSON goes to stdout when stdout is not a terminal, so `fourfold score essay.pdf > essay.json` works. In a terminal it is written to `essay.fourfold.json` in the current directory. `-o` picks the path. Progress goes to stderr; `--quiet` turns it off. Errors are one line and exit 1. The result format is in [docs/scoring-data.md](docs/scoring-data.md).

```shell
fourfold score essay.pdf --endpoint http://localhost:11434/v1 --model gemma3 -o essay.json --plot essay.png
fourfold plot essay.json other.json -o both.png
```

`plot` draws each result file as one point, labelled by its source. It writes a PNG, or an SVG when the name ends in `.svg`. `--test sapply` plots the SapplyValues economic and social scores on the main square instead. When any result has a SapplyValues score, the SapplyValues progressive axis is drawn as a side bar.

Reading the plot (the image at the top is a sample): a point is the mean over the runs. The cross and ellipse are one standard deviation either side on each axis, and the faint dots are the individual runs.

- **Low confidence.** A hollow marker with dashed spread, and "low confidence" in the legend, means the result is flagged (the runs disagree, the text gives thin evidence, or there are fewer than three runs). Read it as a hint, not a measurement.
- **Thin evidence.** When most propositions on an axis have no stated or implied basis in the text, the standard deviation would understate the doubt. That axis draws its plausible range instead: a dashed bar with end caps, horizontal for the economic axis and vertical for the social axis, through the point. The legend says "range shows the plausible span when evidence is thin". An axis with enough evidence keeps its cross, and the ellipse is drawn only when neither axis is thin.
- **Not enough evidence.** An axis with no score (`mean` is null in the result file) cannot be placed. The file is named in the legend with "not enough evidence", has no marker, and `fourfold plot` says so on stderr. If no file can be placed at all, `plot` exits with an error and writes no image. On the SapplyValues side bar, a missing score reads "not enough evidence" and a thin one shows its range as a lighter band behind the marker.
- **One run** has no spread, and is marked "single run".

`score` also prints a short table on stderr (score, range and evidence share for each axis); `--quiet` skips it. The note that nothing could be plotted is printed even under `--quiet`. The result files use `"schema": 2`; `plot` rejects other schemas and says to re-run `score`. The sample images come from a scripted fake model, not a real one (`scripts/build_samples.py`).

## Upgrading from pfc-llm

fourfold keeps no database and no data directory. Earlier versions stored collections in `~/.pfc-llm` (or `$PFC_DIR`). Nothing reads it any more and nothing migrates it: delete it when you no longer need those collections.

## Project Structure

- `fourfold/cli.py`: the Typer command line.
- `fourfold/scoring/`: the shared data file loader, the score formulas and the repeated shuffled runs.
- `fourfold/plot/`: result file reading (`results.py`), the brand palette (`palette.py`) and the figure (`plot.py`).
- `tests/`: pytest suite. Tests run with the network blocked; provider calls are replayed from cassettes in `tests/cassettes`.

## Reading the scores

Each proposition is answered on a four point scale, and every answer records its basis: stated in the text, implied by it, or not addressed. Only stated (weight 1.0) and implied (weight 0.5) answers are scored. Guesses for propositions the text never touches are kept in the result file for transparency but carry no weight. An axis with no stated or implied evidence has no score, and fourfold says "not enough evidence" instead of printing a point. An axis with little evidence (under 40% of its propositions) is marked thin and shown as a range.

The two tests ask about the state, not about parties. Party-centred authoritarian texts can therefore read as libertarian here, because the social items of both tests ask about the existing government, police and surveillance, while such a text argues for authority held by a party. Lenin's *What Is To Be Done?*, his *Left-Wing Communism* and Stalin's *Foundations of Leninism* all read libertarian left on the Political Compass, and the first also on SapplyValues, for this reason. Texts that argue for state power directly, such as Mao's *On the People's Democratic Dictatorship*, read authoritarian left. How the thresholds and anchors were chosen is in `docs/superpowers/reports/2026-12-14-core-scoring.md`.

## Website

The `web/` folder holds a single page version of fourfold. You paste a text, upload a file or give a web address, add your own API key, and the page scores the text in your browser with the same questionnaires and formula as the command line. It shows the point on the Political Compass or SapplyValues plot, how far the runs and the evidence let you trust it, and the answer to each proposition. A result can be downloaded as the same `schema: 2` JSON file the command line writes.

To run it locally:

```shell
cd web && npm install && npm run serve
```

Then open http://localhost:8787. `npm run build` writes the static site to `web/dist`, and `npm test` runs the tests.

Your key stays in the browser. It is sent only to the provider you choose, and it is saved on the device only if you tick "Remember this key on this device". For OpenAI, which may refuse calls made directly from a web page, there is a relay through the site's own server. It is off until you click "Use relay for this session", and it resets when you forget the key. The page needs no third party scripts.

The provider clients are tested against each provider's documented request and response formats and against a local OpenAI-compatible server, not against live keys.

## Development

```shell
uv sync
uv run pytest --cov fourfold
uv run ruff check .
uv run ruff format .
```

To record a new cassette, run the test once with `--record-mode=once --allow-hosts=<host>` and a real key in the environment, then check that the cassette holds no secrets before committing it.

## License

fourfold is licensed under AGPL-3.0 with the Commons Clause. See the [LICENSE](LICENSE) file for more information.

## Contributing

Contributions are welcome! Feel free to open a [discussion](https://github.com/doyled-it/fourfold/discussions) for new features and an [issue](https://github.com/doyled-it/fourfold/issues) for any bugs.

## Acknowledgments

Special thanks to the contributors of the libraries and tools used in this project, including [Typer](https://typer.tiangolo.com/) and [Rich](https://rich.readthedocs.io/).

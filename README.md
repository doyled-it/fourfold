# fourfold

<p align="center">
  <img src="assets/example-plot.png" alt="Example Plot" height="300px">
</p>

fourfold (formerly pfc-llm) scores a document's political position on the Political Compass and SapplyValues by asking a language model to answer each proposition as the document's author would.

> [!NOTE]
> fourfold is being rebuilt. This release is the new base: a uv and Typer project with the original proposition lists and score formulas, tested against recorded pfc-llm results. The scoring command (any OpenAI-compatible endpoint, `claude -p` or `codex exec`) and the plot with spread arrive in the next releases. The old `upload`, `classify`, `ls` and `rm` commands, and the Chroma database behind them, are gone.

<a href="https://codecov.io/gh/doyled-it/fourfold" target="_blank">
    <img src="https://codecov.io/gh/doyled-it/fourfold/branch/main/graph/badge.svg" alt="Code Cov Percentage">
</a>

## Installation

fourfold uses [uv](https://docs.astral.sh/uv/). From a checkout:

```shell
uv sync
uv run fourfold --help
```

## Usage

```shell
fourfold --version
fourfold plot RESULTS... [--save-path ./plot.png]
```

`plot` draws one or more JSON result files (see `data/sapply-outputs/` for examples) on the compass.

## Upgrading from pfc-llm

fourfold keeps no database and no data directory. Earlier versions stored collections in `~/.pfc-llm` (or `$PFC_DIR`). Nothing reads it any more and nothing migrates it: delete it when you no longer need those collections.

## Project Structure

- `fourfold/cli.py`: the Typer command line.
- `fourfold/scoring.py`: the compass and Sapply score formulas.
- `fourfold/propositions.py`: the proposition lists for both tests.
- `fourfold/plot/plot.py`: the compass plot.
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

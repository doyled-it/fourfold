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

# fourfold

<p align="center">
  <img src="docs/img/sample-plot.png" alt="Sample plot: one result in the Libertarian Right quadrant, drawn as numbered run dots around a large mean marker inside a range box, with a progressive axis side bar" height="300px">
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
               [--methods questionnaire|questionnaire,direct] [--direct-batch-size N]
               [-o RESULT.json] [--plot PLOT.png] [--plot-runs] [--quiet]
fourfold plot RESULT.json [RESULT.json ...] [-o fourfold.png] [--test compass|sapply] [--runs]
```

`score` reads a document (a file, an http(s) URL, or `-` for stdin), asks the model every proposition `--runs` times in shuffled order, and writes one JSON result. The backend is any OpenAI-compatible endpoint (`--endpoint` and `--model`, with the key read from the variable named by `--api-key-env`, or from `FOURFOLD_API_KEY`; `OPENAI_API_KEY` is used only when the endpoint is api.openai.com, so it is never sent to another host) or a local agent CLI (`--harness claude` or `--harness codex`). `FOURFOLD_ENDPOINT` and `FOURFOLD_MODEL` set the defaults for `--endpoint` and `--model`. A URL is fetched as typed (so a local server works), but a redirect to a loopback, private or link-local address is refused, and the cloud metadata address is never followed. Text longer than the model can take (`--max-chars` overrides the guess) is condensed first.

The JSON goes to stdout when stdout is not a terminal, so `fourfold score essay.pdf > essay.json` works. In a terminal it is written to `essay.fourfold.json` in the current directory. `-o` picks the path. Progress goes to stderr; `--quiet` turns it off. Errors are one line and exit 1. The result format is in [docs/scoring-data.md](docs/scoring-data.md).

```shell
fourfold score essay.pdf --endpoint http://localhost:11434/v1 --model gemma3 -o essay.json --plot essay.png
fourfold plot essay.json other.json -o both.png
fourfold plot essay.json -o runs.png --runs
```

`plot` draws each result file as its mean marker, labelled by its source. Add `--runs` to draw every run as a numbered dot inside a shaded range box (a run cloud). On `score`, `--plot-runs` does the same for `--plot`, because `--runs` there is the number of scoring runs. It writes a PNG, or an SVG when the name ends in `.svg`. `--test sapply` plots the SapplyValues economic and social scores on the main square instead. When any result has a SapplyValues progressive score, that axis is drawn as a side bar in the same style.

Reading the plot (the image at the top is a sample drawn with `--runs`; without it you get the marker alone, as in [this one](docs/img/sample-plot-means.png)):

- **The large marker** is the mean over the runs, and it is all you see by default. With `--runs` and three or fewer results, each run is a small numbered dot at its own economic and social score, joined to the mean by a thin line, and a run table beside the plot lists every score. With more results the dots stay small and unnumbered so the plot stays readable.
- **The shaded box** (with `--runs`) is the plausible range on each axis (the 95% span the result file stores, not the lowest and highest run). Where the evidence on an axis is enough, the box has crisp edges. Where it is thin, the box fades out at both ends on that axis, and a tag such as "Social axis: thin evidence 26%" gives the share of propositions with a stated or implied basis. Nothing is drawn dashed or hollow. Without `--runs` there is no box, so the legend names the thin axes ("thin evidence: social") instead.
- **Low confidence.** "low confidence" in the legend means the result is flagged (the runs disagree, the text gives thin evidence, or there are fewer than three runs). Read it as a hint, not a measurement.
- **Two methods.** A result file with a `methods.direct` block (schema 3, from `fourfold score --methods questionnaire,direct`) draws a second marker: the same shape and colour with a cut-out centre, joined to the solid questionnaire marker by a thin solid line. The legend inside the image says "solid: questionnaire", "cut-out centre: direct placement" and "joins the two methods". With `--runs` the direct marker also gets its range box and a tag "Direct: n of N passages", but no run dots, because direct placement has one pooled score. An axis with no direct score draws no direct marker and the legend says so. Files without a `methods` block plot exactly as before, and schema 2 and 3 files can be mixed in one plot.
- **Not enough evidence.** An axis cannot be placed when it has no score (`mean` is null in the result file) or when it falls below the evidence floor: fewer than 20% of the propositions have a stated or implied basis (questionnaire), or fewer than 8 passages were scored (direct placement). An axis below the floor keeps its numbers in the result file and the CLI table (shown grey, marked "below the evidence floor") but is never drawn and never agrees or disagrees with the other method. The file is named in the legend with "not enough evidence" and the axes concerned, has no marker, and `fourfold plot` says so on stderr. If no file can be placed at all, `plot` exits with an error and writes no image. On the SapplyValues side bar, a missing score reads "not enough evidence".
- **One run** has no range box and no run dot, only the mean marker, and the legend marks it "single run".

Direct passage placement runs by default on an API backend (`--methods questionnaire,direct`; pass `--methods questionnaire` to skip it). With `--harness claude` or `--harness codex` the default is `--methods questionnaire` instead, and the CLI prints one line saying direct placement was skipped; pass `--methods questionnaire,direct` to run it there. The text is cut into sentences and the model rates each sentence on its own, on an economic, an authority and a cultural scale from 0 to 100 (null when a sentence is off the topic); the mean is the score. That is one short request per sentence and scale, about 1,000 requests for a 50,000 character text, which cost about $0.12 per run on `claude-haiku-5-5` at its API price (measured at $0.10 to $0.15 per text on the calibration anchors; a larger model costs more, about $0.4 for 12,000 characters on `claude-sonnet-5-5`). `--direct-batch-size N` sends N sentences per request to cut that cost, but it moves the scores by up to 3 points, so the default is 1. With `--harness claude` or `--harness codex` each request is a separate CLI call, so about 1,000 of them per 50,000 characters; that is why a harness run skips direct placement unless you ask for it. The result file becomes schema 3 with a `methods` block. The CLI prints a second table and, for each test, whether the two methods agree, disagree, are mixed or were not compared (an axis with no point cannot be compared), with the quadrant each one gives. Agreement is not accuracy: both methods use the same model. Direct placement reads the whole text even when the questionnaire had to condense it. Scores are close to zero for texts that talk little about a topic, and rewording the instructions can move a score by up to 4 points (see [the calibration report](docs/superpowers/reports/2026-12-21-methods-direct.md)). For the evidence and the limits see [docs/superpowers/reports/2026-12-20-alt-methods-research.md](docs/superpowers/reports/2026-12-20-alt-methods-research.md).

`score` also prints a short table on stderr (score, range and evidence share for each axis); `--quiet` skips it. The note that nothing could be plotted is printed even under `--quiet`. The result files use `"schema": 2`, or `"schema": 3` when they carry a `methods` block; `plot` reads both, rejects other schemas and says to re-run `score`. The sample images come from a scripted fake model, not a real one (`scripts/build_samples.py`).

## Upgrading from pfc-llm

fourfold keeps no database and no data directory. Earlier versions stored collections in `~/.pfc-llm` (or `$PFC_DIR`). Nothing reads it any more and nothing migrates it: delete it when you no longer need those collections.

## Project Structure

- `fourfold/cli.py`: the Typer command line.
- `fourfold/scoring/`: the shared data file loader, the score formulas and the repeated shuffled runs.
- `fourfold/plot/`: result file reading (`results.py`), the brand palette (`palette.py`) and the figure (`plot.py`).
- `tests/`: pytest suite. Tests run with the network blocked; provider calls are replayed from cassettes in `tests/cassettes`.

## Reading the scores

Each proposition is answered on a four point scale, and every answer records its basis: stated in the text, implied by it, or not addressed. Only stated (weight 1.0) and implied (weight 0.5) answers are scored. Guesses for propositions the text never touches are kept in the result file for transparency but carry no weight. An axis with no stated or implied evidence has no score, and fourfold says "not enough evidence" instead of printing a point. An axis with under 20% of its propositions backed by the text is also "not enough evidence": its numbers stay in the result file, but there is no point. An axis with little evidence (under 40% of its propositions) is marked thin and shown as a range. Result files written before the floor are read under it.

The two tests ask about the state, not about parties. Party-centred authoritarian texts can therefore read as libertarian here, because the social items of both tests ask about the existing government, police and surveillance, while such a text argues for authority held by a party. Lenin's *What Is To Be Done?*, his *Left-Wing Communism* and Stalin's *Foundations of Leninism* all read libertarian left on the Political Compass, and the first also on SapplyValues, for this reason. Texts that argue for state power directly, such as Mao's *On the People's Democratic Dictatorship*, read authoritarian left. How the thresholds and anchors were chosen is in `docs/superpowers/reports/2026-12-14-core-scoring.md`.

## Website

The `web/` folder holds a single page version of fourfold. You paste a text, upload a file or give a web address, add your own API key, and the page scores the text in your browser with the same questionnaires and formula as the command line. It shows the point on the Political Compass or SapplyValues plot, how far the runs and the evidence let you trust it, and the answer to each proposition. A result can be downloaded as the same JSON file the command line writes (`schema: 2`, or `schema: 3` when it carries a direct placement block).

"See an example" opens a gallery of stored results for known texts: six public-domain classics (Mussolini, Bakunin, Bastiat, Marx and Engels, Mill, Burke) and modern pieces from opposing sides on the same topic (Zionism, campus politics, taxing billionaires). Each was scored once on `claude-haiku-5-5` with both methods, and the page labels it as a stored example with its model and date. Picking one opens it on the Score tab, and "Add to comparison" lets you compare examples. For copyrighted pieces the repository keeps only the scores, the title, author, outlet, date, link and short evidence quotes, never the full text. `scripts/gallery/gallery.json` lists the texts and `scripts/gallery/score.py` scores them; it reads each text at scoring time (from its address, or from a folder you name with `--texts-dir` for pages that block scripts) and writes the result files to `web/public/examples/`.

Direct placement is an option on the Score tab, off by default: tick "Also place with direct placement" and the page runs it after the questionnaire with the same provider, key and model. It makes one request per sentence and scale, so a 50,000 character text is about 1,000 requests, each billed to your key by your provider; the page shows the count before you start and warns above 500. It is not available in relay mode, which allows 30 requests a minute. When a result has both methods the plot shows two markers per result (solid for the questionnaire, a cut-out centre for direct placement, joined by a thin line), a Methods control picks Both, Questionnaire or Direct, and a panel under the plot says for each axis whether the methods agree, are mixed, disagree or were not compared. Both methods use the same model, so agreement is not proof that the placement is right. The compare view shows the same pair for every set.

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

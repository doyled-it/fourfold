import json
import os
import sys
from dataclasses import replace
from pathlib import Path
from typing import Annotated
from urllib.parse import urlparse

import typer
from rich import box, print
from rich.console import Console
from rich.table import Table
from rich.text import Text

from fourfold.backends import BackendError, make_backend, redact
from fourfold.extract import ExtractionError, extract
from fourfold.extract.length import max_chars_for, needs_summary, summarize_to_digest
from fourfold.plot import PlotError, has_point, plot_files, plot_results
from fourfold.scoring import load_data, score_document
from fourfold.scoring.agreement import SAME_MODEL_NOTE, compare_direct
from fourfold.scoring.direct import MAX_DIRECT_BATCH, score_direct
from fourfold.scoring.run import MAX_BATCH, MAX_RUNS

METHODS = ("questionnaire", "direct")

_err = Console(stderr=True, highlight=False)


def _stdout_is_tty() -> bool:
    return sys.stdout.isatty()


def _fail(message: str, secrets: tuple[str | None, ...] = ()) -> typer.Exit:
    """Print a one-line error on stderr and return the exit to raise."""
    line = " ".join(redact(str(message), secrets).split())
    _err.print(f"error: {line}", markup=False, soft_wrap=True)
    return typer.Exit(1)


FLOOR_NOTE = "below the evidence floor"


def _score_cell(axis) -> Text:
    """The score, or grey with the floor note when the axis has no point.

    An axis below the floor keeps its number (so a reader can see it) but is
    never drawn and never compared. An axis with no number says why.
    """
    if axis.mean is None:
        return Text("not enough evidence")
    if axis.not_enough_evidence:
        return Text(f"{axis.mean:+.1f} ({FLOOR_NOTE})", style="dim")
    return Text(f"{axis.mean:+.1f}")


def _range_cell(axis) -> Text:
    if axis.range is None:
        return Text("-")
    text = f"{axis.range[0]:+.1f} to {axis.range[1]:+.1f}"
    return Text(text, style="dim" if axis.not_enough_evidence else "")


def _summary(result) -> Table:
    """Scores per axis: the mean, the plausible range and how much evidence backed it."""
    table = Table(box=box.SIMPLE, pad_edge=False)
    for column in ("Test", "Axis", "Score", "Range", "Evidence"):
        table.add_column(column, no_wrap=True)
    for key, test in result.tests.items():
        for axis, a in test.axes.items():
            evidence = f"{a.evidence_share:.0%}" + (" thin" if a.thin else "")
            table.add_row(key, axis, _score_cell(a), _range_cell(a), evidence)
    return table


def _direct_summary(result) -> Table:
    """Direct placement: the mean, the plausible range and how many passages were scored."""
    table = Table(box=box.SIMPLE, pad_edge=False, title="Direct placement")
    for column in ("Test", "Axis", "Score", "Range", "Passages scored"):
        table.add_column(column, no_wrap=True)
    for key, test in result.methods["direct"].tests.items():
        for axis, a in test.axes.items():
            passages = f"{a.n_scored} of {a.n_passages}" + (" thin" if a.thin else "")
            table.add_row(key, axis, _score_cell(a), _range_cell(a), passages)
    return table


def _agreement_lines(result) -> list[str]:
    min_gap = load_data().direct.agreement.min_gap
    lines: list[str] = []
    for key, agreement in compare_direct(result, min_gap).items():
        states = ", ".join(
            f"{axis} {state.replace('_', ' ')}" for axis, state in agreement.axes.items()
        )
        lines.append(f"Agreement, {key}: {states}.")
        if agreement.quadrant:
            lines.append(agreement.quadrant)
    if lines:
        lines.append(SAME_MODEL_NOTE)
    return lines


def _default_name(source: str) -> str:
    if source == "-":
        return "stdin"
    if "://" in source:
        parsed = urlparse(source)
        stem = Path(parsed.path).stem or parsed.netloc
        return stem or "result"
    return Path(source).stem or "result"


def _version_callback(value: bool) -> None:
    if value:
        from . import __version__ as version

        print(f"fourfold CLI [blue]v{version}[/blue]")
        raise typer.Exit()


cli = typer.Typer(
    help=(
        "[bold][dark_orange]fourfold[/dark_orange] is a CLI for using an LLM to "
        "score documents (HTML, PDF, Markdown, or text) with a political score "
        "according to the Left/Right, Libertarian/Authoritarian political square.[/bold]"
    ),
    add_completion=False,
    no_args_is_help=True,
    context_settings={"help_option_names": ["-h", "--help"]},
    rich_markup_mode="rich",
)


@cli.callback()
def common(
    ctx: typer.Context,
    version: bool = typer.Option(
        None,
        "--version",
        "-v",
        callback=_version_callback,
        help="Print the version and exit.",
    ),
) -> None:
    """A function for getting the app version

    This will call the version_callback function to print the version and exit.

    Arguments:
        ctx: The typer context
        version: A boolean flag for the version
    """
    pass


SCORE_HELP = (
    "Score a document (a file path, an http(s) URL, or - for stdin) with the "
    "Political Compass and SapplyValues questionnaires and write a JSON result. "
    "Choose a backend with --endpoint and --model (any OpenAI-compatible server) "
    "or --harness claude|codex. The environment variables FOURFOLD_ENDPOINT and "
    "FOURFOLD_MODEL supply the defaults for --endpoint and --model."
)


@cli.command(
    "score", help=SCORE_HELP, context_settings={"help_option_names": ["-h", "--help"]}
)
def score(
    source: Annotated[
        str,
        typer.Argument(help="File path, URL, or - to read stdin.", metavar="FILE|URL|-"),
    ],
    endpoint: Annotated[
        str | None,
        typer.Option(
            "--endpoint",
            envvar="FOURFOLD_ENDPOINT",
            help="Base URL of an OpenAI-compatible API. Default: $FOURFOLD_ENDPOINT.",
        ),
    ] = None,
    model: Annotated[
        str | None,
        typer.Option(
            "--model",
            envvar="FOURFOLD_MODEL",
            help="Model name. Default: $FOURFOLD_MODEL.",
        ),
    ] = None,
    harness: Annotated[
        str | None,
        typer.Option("--harness", help="Use a local agent CLI instead: claude or codex."),
    ] = None,
    api_key_env: Annotated[
        str | None,
        typer.Option(
            "--api-key-env",
            help="Name of the environment variable that holds the API key.",
        ),
    ] = None,
    runs: Annotated[
        int, typer.Option("--runs", help=f"Shuffled runs per test, 1 to {MAX_RUNS}.")
    ] = 3,
    tests: Annotated[
        str, typer.Option("--tests", help="Comma-separated: compass, sapply.")
    ] = "compass,sapply",
    batch_size: Annotated[
        int,
        typer.Option("--batch-size", help=f"Propositions per request, 1 to {MAX_BATCH}."),
    ] = 12,
    methods: Annotated[
        str | None,
        typer.Option(
            "--methods",
            help="Comma-separated: questionnaire, direct. Direct placement rates "
            "each passage on its own and is added to the questionnaire. Default: "
            "questionnaire,direct, or questionnaire alone with --harness (about "
            "1,000 CLI calls per 50,000 characters). Pass 'questionnaire' to skip it.",
        ),
    ] = None,
    direct_batch_size: Annotated[
        int | None,
        typer.Option(
            "--direct-batch-size",
            help=f"Passages per request for direct placement, 1 to {MAX_DIRECT_BATCH}. "
            "Default: the data file's value.",
        ),
    ] = None,
    seed: Annotated[
        int | None,
        typer.Option(
            "--seed", help="Seed for the shuffles. Random (and recorded) if unset."
        ),
    ] = None,
    max_chars: Annotated[
        int | None,
        typer.Option(
            "--max-chars",
            help="Longest document sent whole. Longer text is summarised first.",
        ),
    ] = None,
    extractor: Annotated[
        str, typer.Option("--extractor", help="Document reader: auto or docling.")
    ] = "auto",
    output: Annotated[
        Path | None,
        typer.Option(
            "--output",
            "-o",
            help="Write the JSON here. Default: stdout when piped, "
            "otherwise NAME.fourfold.json in the current directory.",
        ),
    ] = None,
    plot_path: Annotated[
        Path | None, typer.Option("--plot", help="Also write a plot (.png or .svg).")
    ] = None,
    plot_runs: Annotated[
        bool,
        typer.Option(
            "--plot-runs",
            help="With --plot, also draw each run and its range (means only by default).",
        ),
    ] = False,
    quiet: Annotated[
        bool, typer.Option("--quiet", help="No progress messages on stderr.")
    ] = False,
) -> None:
    """Score one document and write the result."""
    secret = os.environ.get(api_key_env) if api_key_env else None
    try:
        _run_score(
            source, endpoint, model, harness, api_key_env, runs, tests, batch_size,
            seed, max_chars, extractor, output, plot_path, plot_runs, quiet,
            methods, direct_batch_size,
        )  # fmt: skip
    except (ExtractionError, BackendError, PlotError, ValueError, OSError) as exc:
        raise _fail(str(exc), (secret,)) from None


def _run_score(
    source, endpoint, model, harness, api_key_env, runs, tests, batch_size,
    seed, max_chars, extractor, output, plot_path, plot_runs, quiet,
    methods=None, direct_batch_size=None,
) -> None:  # fmt: skip
    skipped_direct = False
    if methods is None:
        skipped_direct = harness is not None
        methods = "questionnaire" if skipped_direct else "questionnaire,direct"
    chosen_methods = tuple(m.strip() for m in methods.split(",") if m.strip())
    bad = [m for m in chosen_methods if m not in METHODS]
    if not chosen_methods or bad:
        raise ValueError(
            f"--methods must name {' and/or '.join(METHODS)}, got "
            f"{bad[0] if bad else methods!r}."
        )
    if "questionnaire" not in chosen_methods:
        raise ValueError(
            "--methods must include questionnaire: direct placement is added to it, "
            "not a replacement."
        )
    if direct_batch_size is not None and not 1 <= direct_batch_size <= MAX_DIRECT_BATCH:
        raise ValueError(
            f"--direct-batch-size must be between 1 and {MAX_DIRECT_BATCH}, "
            f"got {direct_batch_size}."
        )
    if not 1 <= runs <= MAX_RUNS:
        raise ValueError(f"--runs must be between 1 and {MAX_RUNS}, got {runs}.")
    if not 1 <= batch_size <= MAX_BATCH:
        raise ValueError(
            f"--batch-size must be between 1 and {MAX_BATCH}, got {batch_size}."
        )
    chosen = tuple(t.strip() for t in tests.split(",") if t.strip())
    known = list(load_data().tests)
    unknown = [t for t in chosen if t not in known]
    if not chosen or unknown:
        raise ValueError(
            f"--tests must name {' and/or '.join(known)}, got {unknown[0] if unknown else tests!r}."
        )

    def say(message: str) -> None:
        if not quiet:
            _err.print(message, markup=False, soft_wrap=True)

    if skipped_direct:
        say(
            "Direct placement skipped: with --harness it is about 1,000 CLI calls per "
            "50,000 characters. Add --methods questionnaire,direct to run it."
        )
    say(f"Reading {source}")
    document = extract(source, extractor=extractor)
    backend = make_backend(endpoint, model, harness, api_key_env)
    text = document.text
    full_text = text  # direct placement reads passages, so it never needs a digest
    limit = max_chars_for(model, max_chars)
    if needs_summary(text, limit):
        say(f"The document has {len(text):,} characters; summarising to fit {limit:,}.")
        text = summarize_to_digest(text, backend.complete_text, limit)
    status = (
        _err.status("Scoring", spinner="dots") if not quiet and _err.is_terminal else None
    )

    def progress(message: str) -> None:
        if status is not None:
            status.update(f"Scoring: {message}")
        else:
            say(message)

    if status is not None:
        status.start()
    try:
        result = score_document(
            text,
            backend,
            tests=chosen,
            runs=runs,
            batch_size=batch_size,
            seed=seed,
            source=None if source == "-" else source,
            progress=None if quiet else progress,
        )
        if "direct" in chosen_methods:
            direct = score_direct(
                full_text,
                backend,
                tests=chosen,
                batch_size=direct_batch_size,
                seed=result.seed,
                progress=None if quiet else progress,
            )
            result = replace(result, methods={"direct": direct})
    finally:
        if status is not None:
            status.stop()
    body = json.dumps(result.to_dict(), indent=2) + "\n"
    if output is None and not _stdout_is_tty():
        sys.stdout.write(body)
    else:
        target = output or Path(f"{_default_name(source)}.fourfold.json")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(body, encoding="utf-8")
        say(f"Wrote {target}")
    if not quiet:
        _err.print(_summary(result))
        if "direct" in result.methods:
            _err.print(_direct_summary(result))
            for line in _agreement_lines(result):
                say(line)
    if plot_path is not None:
        label = result.source or "stdin"
        main_test = "compass" if "compass" in result.tests else next(iter(result.tests))
        if has_point(result, main_test):
            plot_results([result], [label], plot_path, main_test, plot_runs)
            say(f"Wrote {plot_path}")
        else:
            _err.print(
                f"Not plotted: {main_test} has an axis with not enough evidence, "
                "so there is no point to draw.",
                markup=False,
                soft_wrap=True,
            )


@cli.command(
    "plot",
    help=(
        "Plot one or more result files written by `fourfold score`. Each file is "
        "one point, labelled by its source (or file name)."
    ),
    context_settings={"help_option_names": ["-h", "--help"]},
)
def plot(
    results: Annotated[
        list[Path],
        typer.Argument(
            help="Result JSON files from `fourfold score`.", metavar="RESULT.json..."
        ),
    ],
    output: Annotated[
        Path,
        typer.Option("--output", "-o", help="Image to write. .svg gives an SVG."),
    ] = Path("fourfold.png"),
    test: Annotated[
        str, typer.Option("--test", help="Main plot: compass or sapply.")
    ] = "compass",
    runs: Annotated[
        bool,
        typer.Option(
            "--runs",
            help="Also draw each run as a numbered dot and the range as a box. "
            "Without it each result is its mean marker alone.",
        ),
    ] = False,
) -> None:
    try:
        skipped = plot_files(results, output, test, runs)
    except (PlotError, OSError) as exc:
        raise _fail(str(exc)) from None
    for name in skipped:
        _err.print(
            f"{name}: not enough evidence on an axis, so it has no marker "
            "(it is named in the legend).",
            markup=False,
            soft_wrap=True,
        )
    _err.print(f"Wrote {output}", markup=False)


if __name__ == "__main__":
    cli()

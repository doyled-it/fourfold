import json
from typing import Annotated

import typer
from rich import print

from fourfold.plot import plot_results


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


@cli.command(
    "plot",
    help="Plot one or more JSON result files.",
    context_settings={"help_option_names": ["-h", "--help"]},
)
def plot(
    collections: Annotated[
        list[str],
        typer.Argument(
            help="The file paths to the JSON results to plot the results for."
        ),
    ],
    save_path: Annotated[
        str,
        typer.Option(
            "--save-path",
            "-s",
            help="The path to save the plot to.",
        ),
    ] = "./plot.png",
) -> None:
    """Plot the classification results for multiple collections.

    Arguments:
        collections: The file paths to the JSON results to plot the results for.
        save_path: The path to save the plot to.
    """
    econ_scores = []
    soc_scores = []
    prog_scores = []
    collection_names = []
    for collection in collections:
        with open(collection) as f:
            results = json.load(f)
            econ_scores.append(results["economic"])
            soc_scores.append(results["social"])
            prog_scores.append(results["progressive"])
            collection_names.append(results["collection"])
    plot_results(
        econ_scores,
        soc_scores,
        collection_names,
        progressive_values=prog_scores,
        save_path=save_path,
    )


if __name__ == "__main__":
    cli()

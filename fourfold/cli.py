import json
import os
from pathlib import Path
from typing import Annotated, Optional

import nltk
import typer
from chromadb import Client
from chromadb.config import Settings
from dotenv import load_dotenv
from langchain_chroma import Chroma
from langchain_community.document_loaders import (
    TextLoader,
    UnstructuredMarkdownLoader,
    UnstructuredURLLoader,
)
from langchain_community.vectorstores.utils import filter_complex_metadata
from langchain_openai import OpenAIEmbeddings
from langchain_unstructured import UnstructuredLoader
from rich import print
from unstructured.cleaners.core import clean_extra_whitespace

from fourfold.chain.classifier import Algorithm, Classifier
from fourfold.plot import plot_results
from fourfold.utils.log import create_logger

load_dotenv()

os.environ["ANONYMIZED_TELEMETRY"] = "False"

log = create_logger(__name__)

if os.environ.get("PFC_DIR", None) is not None:
    pfc_dir = Path(os.environ["PFC_DIR"]).expanduser()
else:
    homedir = Path.home().expanduser()
    pfc_dir = homedir / ".pfc-llm"

if not pfc_dir.exists():
    pfc_dir.mkdir(parents=True)

db_loc = pfc_dir / "chroma"


def _version_callback(value: bool) -> None:
    if value:
        from . import __version__ as version

        print(f"fourfold CLI [blue]v{version}[/blue]")
        raise typer.Exit()


cli = typer.Typer(
    help=(
        "[bold][dark_orange]fourfold[/dark_orange] is a CLI for using an LLM to "
        "classify documents (HTML, PDF, Markdown, or text) with a political score "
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
    "upload",
    help="Upload a file to a Chroma DB collection.",
    context_settings={"help_option_names": ["-h", "--help"]},
)
def upload(
    collection: Annotated[
        str, typer.Argument(help="The name of the collection to upload the file to.")
    ],
    file: Annotated[
        Optional[str],
        typer.Option("--file", "-f", help="Path to the file to upload to the Chroma DB."),
    ] = None,
    url: Annotated[
        Optional[str],
        typer.Option("--url", "-u", help="Webpage to upload to the Chroma DB."),
    ] = None,
) -> None:
    """Upload a file to a Chroma DB collection.

    Arguments:
        file: Path to the file to upload to the Chroma DB.
        collection: The name of the collection to upload the file to.
    """
    if file is None and url is None:
        message = "Please provide either a file or a URL."
        log.error(message)
        raise ValueError(message)

    if file is not None and url is not None:
        message = "Please provide only one of file or URL."
        log.error(message)
        raise ValueError(message)

    if file is not None:
        if not Path(file).exists():
            message = f"File not found: {file}"
            log.error(message)
            raise FileNotFoundError(message)

    embedding_function = OpenAIEmbeddings(model="text-embedding-3-small")
    chroma = Chroma(
        collection_name=collection,
        persist_directory=str(db_loc),
        embedding_function=embedding_function,
    )

    if file is not None:
        log.info(f"Uploading {file} to {collection}...")
        if (
            file.lower().endswith(".html")
            or file.lower().endswith(".pdf")
            or file.lower().endswith(".pptx")
            or file.lower().endswith(".docx")
        ):
            nltk.download("punkt_tab")
            nltk.download("averaged_perceptron_tagger_eng")
            docs = filter_complex_metadata(
                UnstructuredLoader(
                    file_path=file,
                    post_processors=[clean_extra_whitespace],
                ).load_and_split()
            )
            chroma.add_documents(docs)
        elif file.lower().endswith(".txt"):
            chroma.add_documents(TextLoader(file).load_and_split())
        elif file.lower().endswith(".md"):
            chroma.add_documents(
                UnstructuredMarkdownLoader(
                    file_path=file, post_processors=[clean_extra_whitespace]
                ).load_and_split()
            )
        else:
            message = f"Unsupported file type: {file}"
            log.error(message)
            raise ValueError(message)
    else:
        log.info(f"Uploading {url} to {collection}...")
        chroma.add_documents(
            filter_complex_metadata(
                UnstructuredURLLoader(
                    urls=[url], post_processors=[clean_extra_whitespace]
                ).load_and_split()
            )
        )


@cli.command(
    "classify",
    help="Classify a collection with an LLM.",
    context_settings={"help_option_names": ["-h", "--help"]},
)
def classify(
    collection: Annotated[
        str,
        typer.Argument(help="The name of the collection to classify."),
    ],
    llm: Annotated[
        str,
        typer.Option(
            "--llm", "-l", help="The name of the OpenAI LLM to use for classification."
        ),
    ] = "gpt-4o-mini",
    save_results: Annotated[
        bool,
        typer.Option(
            "--save-results",
            "-s",
            help="Save the classification results to a figure and JSON.",
        ),
    ] = False,
    output_path: Annotated[
        Optional[str],
        typer.Option(
            "--output-path",
            "-o",
            help="The path to save the classification results to.",
        ),
    ] = None,
    algorithm: Annotated[
        Algorithm,
        typer.Option(
            "--algorithm",
            "-a",
            help="The algorithm to use for classification.",
            case_sensitive=False,
        ),
    ] = Algorithm.compass,
) -> None:
    """Classify a document with the Chroma LLM.

    Arguments:
        collection: The name of the collection to classify.
        llm: The name of the OpenAI LLM to use for classification.
        save_results: Save the classification results to a figure.
        output_path: The path to save the classification results to.
        algorithm: The algorithm to use for classification.
    """
    classifier = Classifier(chroma_location=str(db_loc), openai_model=llm)
    score_dict = classifier.classify(collection, algorithm=algorithm)
    print(f"\nClassification results for collection: [blue]{collection}[/blue]")
    print(f"\t- Economic: {score_dict['economic']:0.2f}")
    print(f"\t- Social: {score_dict['social']:0.2f}")
    if score_dict["progressive"] is not None:
        print(f"\t- Progressive: {score_dict['progressive']:0.2f}")

    if save_results or output_path is not None:
        if output_path is None:
            output_path = f"./{collection}-{algorithm.value}.json"
        with open(f"{output_path}", "w") as f:
            json.dump(score_dict, f, indent=2)

        plot_results(
            [score_dict["economic"]],
            [score_dict["social"]],
            [collection],
            progressive_values=[score_dict["progressive"]],
            save_path=f"{output_path.parent / output_path.stem}.png",
        )


@cli.command(
    "ls",
    help="List the collections in the Chroma DB.",
    context_settings={"help_option_names": ["-h", "--help"]},
)
def ls() -> None:
    """List the collections in the Chroma DB."""
    db = Client(settings=Settings(persist_directory=str(db_loc), is_persistent=True))
    collections = db.list_collections()
    print(f"\nFound {len(collections)} collection(s):")
    [print(f"\t- [blue]{collection.name}[/blue]") for collection in collections]


@cli.command(
    "plot",
    help="Plot the classification results for multiple collections.",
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
        with open(collection, "r") as f:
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


@cli.command(
    "rm",
    help="Remove a collection from the Chroma DB.",
    context_settings={"help_option_names": ["-h", "--help"]},
)
def rm(
    collection: Annotated[
        str, typer.Argument(help="The name of the collection to remove.")
    ],
) -> None:
    """Remove a collection from the Chroma DB.

    Arguments:
        collection: The name of the collection to remove.
    """
    db = Chroma(collection_name=collection, persist_directory=str(db_loc))
    db.delete_collection()
    print(f"Removed collection: [blue]{collection}[/blue]")


if __name__ == "__main__":
    cli()

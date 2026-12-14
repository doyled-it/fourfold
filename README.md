# fourfold

<p align="center">
  <img src="assets/example-plot.png" alt="Example Plot" height="300px">
</p>

fourfold (formerly pfc-llm) is a command-line interface (CLI) tool designed to classify documents (HTML, PDF, Markdown, or text) with a political score according to the Left/Right, Libertarian/Authoritarian political compass, based on the Sapply test. This tool leverages Large Language Models (LLMs) to analyze and categorize documents into collections stored in a Chroma DB.

<a href="https://github.com/psf/black" target="_blank">
    <img src="https://img.shields.io/badge/code%20style-black-000000.svg" alt="Code Style: black">
</a>
<a href="https://codecov.io/gh/doyled-it/fourfold" target="_blank">
    <img src="https://codecov.io/gh/doyled-it/fourfold/branch/main/graph/badge.svg" alt="Code Cov Percentage">
</a>

<br>

## Table of Contents

- [Features](#features)
- [Installation](#installation)
- [Usage](#usage)
  - [General Usage](#general-usage)
  - [Upload a Document](#upload-a-document)
  - [Classify a Collection](#classify-a-collection)
  - [List Collections](#list-collections)
  - [Plot Classification Results](#plot-classification-results)
  - [Remove a Collection](#remove-a-collection)
- [Project Structure](#project-structure)
- [Development](#development)
  - [Running Tests](#running-tests)
  - [Code Formatting](#code-formatting)
- [License](#license)
- [Contributing](#contributing)
- [Contact](#contact)
- [Acknowledgments](#acknowledgments)

## Features

- **Upload Documents**: Upload files or URLs to Chroma DB collections for classification.
- **Classify Documents**: Classify documents in a collection using an OpenAI LLM with configurable algorithms.
- **List Collections**: List all existing collections in the Chroma DB.
- **Plot Results**: Visualize classification results for multiple collections in a graphical format.
- **Remove Collections**: Remove unwanted collections from the Chroma DB.

## Installation

fourfold is managed using [Poetry](https://python-poetry.org/), which handles dependencies and packaging. Ensure you have Poetry installed, then run the following command to install fourfold and its dependencies:

```shell
poetry install
```

## Usage

fourfold is a CLI tool with various commands. Below is a summary of the available commands:

> [!IMPORTANT]
> In order to `upload` and `classify` (the main functionality), you must have the `OPENAI_API_KEY` environment variable set.

### General Usage

```shell
fourfold --help
```

Displays the help message with details on how to use each command.

### Upload a Document

```shell
fourfold upload [OPTIONS] COLLECTION
```

- `COLLECTION`: The name of the collection to upload the file or URL to.
- Options:
  - `--file, -f`: Path to the file to upload.
  - `--url, -u`: URL of the webpage to upload.

Example:

```shell
fourfold upload my_collection --file /path/to/document.pdf
```

### Classify a Collection

```shell
fourfold classify [OPTIONS] COLLECTION
```

- `COLLECTION`: The name of the collection to classify.
- Options:
  - `--llm, -l`: The name of the OpenAI LLM to use for classification (default: `gpt-4o-mini`).
  - `--save-results, -s`: Save the classification results to a figure and JSON file (default: `False`).
  - `--output-path, -o`: The path to save the classification results to (default: `./`).
  - `--algorithm, -a`: The algorithm to use for classification (`compass`, `sapply`).

Example:

```shell
fourfold classify my_collection --llm gpt-4o-mini --save-results
```

### List Collections

```shell
fourfold ls
```

Lists all existing collections in the Chroma DB.

### Plot Classification Results

```shell
fourfold plot [OPTIONS] COLLECTIONS...
```

- `COLLECTIONS...`: File paths to the JSON results to plot the classification results for.
- Options:
  - `--save-path, -s`: The path to save the plot (default: `./plot.png`).

Example:

```shell
fourfold plot my_collection-results.json --save-path ./my_plot.png
```

### Remove a Collection

```shell
fourfold rm [OPTIONS] COLLECTION
```

- `COLLECTION`: The name of the collection to remove.

Example:

```shell
fourfold rm my_collection
```

## Project Structure

- `fourfold/`: Contains the core modules for the CLI.
  - `chain/classifier.py`: Implements the classification logic. Core functionality.
  - `plot/plot.py`: Handles plotting of classification results.
  - `utils/log.py`: Utility for creating loggers.
  - `cli.py`: Command-line interface (CLI) implementation. Plotting, classifying, uploading, etc.
  - `propositions.py`: Propositions for the two political ideology tests.
- `pyproject.toml`: Configuration for Poetry, including dependencies and project metadata.
- `README.md`: This file, which provides an overview of the project.

## Development

For development, Poetry is used to manage dependencies. To set up the development environment, run:

```shell
poetry install --with dev
```

### Running Tests

fourfold uses `pytest` for testing. To run the tests, use:

```shell
poetry run pytest --cov fourfold fourfold
```

### Code Formatting

This project uses `black` for code formatting and `isort` for sorting imports. To format the code, run:

```shell
poetry run black --config pyproject.toml .
poetry run isort --sp pyproject.toml .
```

## License

fourfold is licensed under AGPL-3.0 with the Commons Clause. See the [LICENSE](LICENSE) file for more information.

## Contributing

Contributions are welcome! Feel free to open a [discussion](https://github.com/doyled-it/fourfold/discussions) for new features and an [issue](https://github.com/doyled-it/fourfold/issues) for any bugs.

## Acknowledgments

Special thanks to the contributors of the libraries and tools used in this project, including [LangChain](https://github.com/langchain-ai/langchain), [Typer](https://typer.tiangolo.com/), and [Rich](https://rich.readthedocs.io/).

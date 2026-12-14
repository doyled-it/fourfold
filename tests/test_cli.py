import json
import shutil
from pathlib import Path

from typer.testing import CliRunner

from fourfold import __version__
from fourfold.cli import cli

RECORDED = Path(__file__).parent.parent / "data" / "sapply-outputs"

runner = CliRunner()


def test_version():
    result = runner.invoke(cli, ["--version"])
    assert result.exit_code == 0
    assert f"fourfold CLI v{__version__}" in result.stdout


def test_help_lists_plot_and_no_collection_commands():
    result = runner.invoke(cli, ["--help"])
    assert result.exit_code == 0
    assert "plot" in result.stdout
    for removed in ("upload", "classify", "ls", "rm"):
        assert f"\n│ {removed} " not in result.stdout


def test_plot_writes_a_png(tmp_path):
    source = tmp_path / "result.json"
    shutil.copy(RECORDED / "chomsky-truthout-sapply.json", source)
    out = tmp_path / "plot.png"
    result = runner.invoke(cli, ["plot", str(source), "-s", str(out)])
    assert result.exit_code == 0, result.output
    assert out.read_bytes().startswith(b"\x89PNG")


def test_plot_missing_file_fails(tmp_path):
    result = runner.invoke(cli, ["plot", str(tmp_path / "nope.json")])
    assert result.exit_code != 0


def test_recorded_output_shape():
    data = json.loads((RECORDED / "chomsky-truthout-sapply.json").read_text())
    assert {"collection", "economic", "social", "progressive", "answers"} <= data.keys()

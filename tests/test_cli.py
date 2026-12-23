"""The fourfold command line, driven with a fake backend. No network."""

import json
import re
from pathlib import Path

import pytest
from fakes import DOC, FakeBackend
from typer.testing import CliRunner

import fourfold.cli as cli_module
from fourfold import __version__
from fourfold.backends.base import BackendError
from fourfold.cli import cli

runner = CliRunner()
SECRET = "sk-test-0123456789abcdef"


class BothBackend(FakeBackend):
    """Answers questionnaire prompts and direct-placement prompts."""

    def __init__(self, direct_score=65):
        super().__init__(lambda test, pid, call: ("agree", "disagree")[pid % 2])
        self.direct_prompts: list[str] = []
        self.direct_score = direct_score

    def _raw_json(self, prompt, response_model):
        if "Questionnaire:" in prompt:
            return super()._raw_json(prompt, response_model)
        self.direct_prompts.append(prompt)
        rows = re.findall(r"^\[(\d+)\] ", prompt, re.MULTILINE)
        scores = [{"id": int(i), "score": self.direct_score} for i in rows]
        return json.dumps({"scores": scores})


@pytest.fixture
def backend(monkeypatch):
    fake = BothBackend()
    calls = []

    def fake_make(endpoint, model, harness, api_key_env=None):
        calls.append((endpoint, model, harness, api_key_env))
        return fake

    monkeypatch.setattr(cli_module, "make_backend", fake_make)
    fake.make_calls = calls
    return fake


@pytest.fixture
def doc(tmp_path):
    path = tmp_path / "essay.txt"
    path.write_text(DOC + "\n")
    return path


def test_version():
    result = runner.invoke(cli, ["--version"])
    assert result.exit_code == 0
    assert f"fourfold CLI v{__version__}" in result.stdout


def test_score_and_plot_are_registered():
    names = {c.name or c.callback.__name__ for c in cli.registered_commands}
    assert names == {"score", "plot"}


def test_help_documents_the_environment_defaults():
    out = runner.invoke(cli, ["score", "--help"]).stdout
    assert "FOURFOLD_ENDPOINT" in out
    assert "FOURFOLD_MODEL" in out


def test_score_file_writes_json_to_stdout_when_not_a_tty(backend, doc):
    result = runner.invoke(
        cli, ["score", str(doc), "--endpoint", "http://x/v1", "--model", "m"]
    )
    assert result.exit_code == 0, result.output
    data = json.loads(result.stdout)
    assert data["schema"] == 3  # direct placement runs by default
    assert data["source"] == str(doc)
    assert data["runs"] == 3
    assert list(data["tests"]) == ["compass", "sapply"]
    assert data["model"] == "fake / fake-model"


def test_progress_goes_to_stderr_not_stdout(backend, doc):
    result = runner.invoke(cli, ["score", str(doc), "--model", "m"])
    json.loads(result.stdout)  # stdout is only the JSON
    assert result.stderr is not None


def test_score_from_stdin(backend):
    result = runner.invoke(cli, ["score", "-", "--model", "m"], input=DOC + "\n")
    assert result.exit_code == 0, result.output
    assert json.loads(result.stdout)["source"] is None


def test_options_are_passed_through(backend, doc):
    result = runner.invoke(
        cli,
        [
            "score", str(doc),
            "--endpoint", "http://host/v1",
            "--model", "gpt-x",
            "--api-key-env", "MY_KEY",
            "--runs", "2",
            "--tests", "compass",
            "--batch-size", "30",
            "--seed", "77",
        ],
    )  # fmt: skip
    assert result.exit_code == 0, result.output
    assert backend.make_calls == [("http://host/v1", "gpt-x", None, "MY_KEY")]
    data = json.loads(result.stdout)
    assert data["runs"] == 2
    assert data["seed"] == 77
    assert list(data["tests"]) == ["compass"]
    assert len(backend.prompts) == 2 * 3  # 62 propositions in batches of 30, 2 runs


def test_harness_option(backend, doc):
    result = runner.invoke(
        cli,
        ["score", str(doc), "--harness", "claude", "--tests", "compass", "--runs", "1"],
    )
    assert result.exit_code == 0, result.output
    assert backend.make_calls == [(None, None, "claude", None)]


def test_environment_defaults(backend, doc, monkeypatch):
    monkeypatch.setenv("FOURFOLD_ENDPOINT", "http://env/v1")
    monkeypatch.setenv("FOURFOLD_MODEL", "env-model")
    result = runner.invoke(cli, ["score", str(doc), "--runs", "1", "--tests", "compass"])
    assert result.exit_code == 0, result.output
    assert backend.make_calls == [("http://env/v1", "env-model", None, None)]


def test_flags_beat_the_environment(backend, doc, monkeypatch):
    monkeypatch.setenv("FOURFOLD_MODEL", "env-model")
    runner.invoke(
        cli,
        ["score", str(doc), "--model", "flag-model", "--runs", "1", "--tests", "compass"],
    )
    assert backend.make_calls[0][1] == "flag-model"


def test_output_option_writes_the_file(backend, doc, tmp_path):
    out = tmp_path / "res.json"
    result = runner.invoke(
        cli,
        [
            "score",
            str(doc),
            "--model",
            "m",
            "-o",
            str(out),
            "--runs",
            "1",
            "--tests",
            "compass",
        ],
    )
    assert result.exit_code == 0, result.output
    assert result.stdout == ""
    assert json.loads(out.read_text())["schema"] == 3


def test_default_file_when_stdout_is_a_tty(backend, doc, tmp_path, monkeypatch):
    monkeypatch.setattr(cli_module, "_stdout_is_tty", lambda: True)
    monkeypatch.chdir(tmp_path)
    result = runner.invoke(
        cli, ["score", str(doc), "--model", "m", "--runs", "1", "--tests", "compass"]
    )
    assert result.exit_code == 0, result.output
    written = tmp_path / "essay.fourfold.json"
    assert json.loads(written.read_text())["source"] == str(doc)
    assert "essay.fourfold.json" in result.output


def test_plot_option_also_writes_a_plot(backend, doc, tmp_path):
    png = tmp_path / "p.png"
    result = runner.invoke(
        cli,
        [
            "score",
            str(doc),
            "--model",
            "m",
            "--plot",
            str(png),
            "--runs",
            "2",
            "--tests",
            "compass",
        ],
    )
    assert result.exit_code == 0, result.output
    assert png.read_bytes().startswith(b"\x89PNG")
    json.loads(result.stdout)


def test_quiet_keeps_stderr_empty(backend, doc):
    result = runner.invoke(
        cli,
        [
            "score",
            str(doc),
            "--model",
            "m",
            "--quiet",
            "--runs",
            "1",
            "--tests",
            "compass",
        ],
    )
    assert result.exit_code == 0
    assert result.stderr == ""


def test_long_document_is_summarised_first(backend, tmp_path):
    big = tmp_path / "big.txt"
    big.write_text(("A paragraph about taxes and trade. " * 20 + "\n\n") * 10)
    result = runner.invoke(
        cli,
        [
            "score",
            str(big),
            "--model",
            "m",
            "--max-chars",
            "800",
            "--runs",
            "1",
            "--tests",
            "compass",
        ],
    )
    assert result.exit_code == 0, result.output
    assert backend.texts, "complete_text was never called"
    assert "digest" in backend.prompts[0]


def test_short_document_is_not_summarised(backend, doc):
    runner.invoke(
        cli, ["score", str(doc), "--model", "m", "--runs", "1", "--tests", "compass"]
    )
    assert backend.texts == []


@pytest.fixture
def both(monkeypatch):
    fake = BothBackend()
    monkeypatch.setattr(cli_module, "make_backend", lambda *a, **k: fake)
    return fake


@pytest.fixture
def prose(tmp_path):
    path = tmp_path / "prose.txt"
    path.write_text(
        " ".join(f"Sentence number {n} says something quite plain." for n in range(30))
    )
    return path


def test_methods_default_to_both(both, prose):
    result = runner.invoke(cli, ["score", str(prose), "--model", "m", "--runs", "1"])
    assert result.exit_code == 0, result.output
    assert len(both.direct_prompts) == 90
    data = json.loads(result.stdout)
    assert data["schema"] == 3 and "direct" in data["methods"]


def test_questionnaire_alone_skips_direct_placement(both, prose):
    result = runner.invoke(
        cli,
        ["score", str(prose), "--model", "m", "--runs", "1"]
        + ["--methods", "questionnaire"],
    )
    assert result.exit_code == 0, result.output
    assert both.direct_prompts == []
    data = json.loads(result.stdout)
    assert data["schema"] == 2 and "methods" not in data


def test_direct_method_adds_a_methods_block_and_agreement_lines(both, prose):
    result = runner.invoke(
        cli,
        [
            "score",
            str(prose),
            "--model",
            "m",
            "--runs",
            "1",
            "--methods",
            "questionnaire,direct",
        ],
    )
    assert result.exit_code == 0, result.output
    data = json.loads(result.stdout)
    assert data["schema"] == 3
    direct = data["methods"]["direct"]
    assert direct["passages"] == 30 and direct["calls"] == 90
    assert direct["seed"] == data["seed"]
    assert direct["tests"]["compass"]["axes"]["economic"]["mean"] == pytest.approx(3.0)
    assert "Direct placement" in result.stderr
    assert "Agreement, compass:" in result.stderr
    assert "same model" in result.stderr


def test_direct_placement_reads_the_whole_document_even_when_the_questionnaire_is_summarised(
    both, tmp_path
):
    big = tmp_path / "big.txt"
    big.write_text(("A paragraph about taxes and trade today. " * 20 + "\n\n") * 10)
    result = runner.invoke(
        cli,
        ["score", str(big), "--model", "m", "--max-chars", "800", "--runs", "1",
         "--tests", "compass", "--methods", "questionnaire,direct"],
    )  # fmt: skip
    assert result.exit_code == 0, result.output
    assert both.texts, "the questionnaire was not summarised"
    assert "digest" in both.prompts[0]
    assert any("A paragraph about taxes" in p for p in both.direct_prompts)
    assert not any("digest" in p for p in both.direct_prompts)


def test_direct_batch_size_option(both, prose):
    result = runner.invoke(
        cli,
        ["score", str(prose), "--model", "m", "--runs", "1", "--tests", "compass",
         "--methods", "questionnaire,direct", "--direct-batch-size", "10"],
    )  # fmt: skip
    assert result.exit_code == 0, result.output
    assert json.loads(result.stdout)["methods"]["direct"]["batch_size"] == 10
    assert len(both.direct_prompts) == 6  # economic and authority, 3 batches of 10


@pytest.mark.parametrize(
    "args, message",
    [
        (["--methods", "bogus"], "bogus"),
        (["--methods", "direct"], "questionnaire"),
        (["--methods", ""], "--methods"),
        (
            ["--methods", "questionnaire,direct", "--direct-batch-size", "99"],
            "direct-batch-size",
        ),
    ],
)
def test_method_option_errors(both, prose, args, message):
    result = runner.invoke(cli, ["score", str(prose), "--model", "m", *args])
    assert result.exit_code == 1
    assert message in result.stderr
    assert len(result.stderr.strip().splitlines()) == 1


@pytest.mark.parametrize(
    "args, message",
    [
        (["score", "nope.txt", "--model", "m"], "nope.txt"),
        (["score", "x.txt", "--model", "m", "--runs", "9"], "runs"),
        (["score", "x.txt", "--model", "m", "--tests", "bogus"], "bogus"),
        (["score", "x.txt", "--model", "m", "--extractor", "weird"], "weird"),
    ],
)
def test_errors_are_one_line_with_exit_one(
    backend, doc, tmp_path, monkeypatch, args, message
):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "x.txt").write_text("some text")
    result = runner.invoke(cli, [*args, "--quiet"])
    assert result.exit_code == 1, result.output
    assert "Traceback" not in result.output
    assert message in result.stderr
    assert result.stderr.strip().count("\n") == 0
    assert result.stdout == ""


def test_backend_error_is_one_line_and_hides_the_key(doc, monkeypatch):
    monkeypatch.setenv("MY_KEY", SECRET)

    def boom(*a, **k):
        raise BackendError(f"401 Unauthorized for key {SECRET}")

    monkeypatch.setattr(cli_module, "make_backend", boom)
    result = runner.invoke(
        cli, ["score", str(doc), "--model", "m", "--api-key-env", "MY_KEY"]
    )
    assert result.exit_code == 1
    assert SECRET not in result.output
    assert "Traceback" not in result.output
    assert "[REDACTED]" in result.stderr


def test_backend_error_during_scoring(doc, monkeypatch):
    class Failing(FakeBackend):
        def _raw_json(self, prompt, response_model):
            raise BackendError("the model server is down")

    monkeypatch.setattr(cli_module, "make_backend", lambda *a, **k: Failing())
    result = runner.invoke(cli, ["score", str(doc), "--model", "m"])
    assert result.exit_code == 1
    assert "the model server is down" in result.stderr
    assert "Traceback" not in result.output


def test_key_value_is_never_echoed_on_success(backend, doc, monkeypatch):
    monkeypatch.setenv("MY_KEY", SECRET)
    result = runner.invoke(
        cli,
        [
            "score",
            str(doc),
            "--model",
            "m",
            "--api-key-env",
            "MY_KEY",
            "--runs",
            "1",
            "--tests",
            "compass",
        ],
    )
    assert SECRET not in result.output
    assert SECRET not in result.stdout


# plot


@pytest.fixture
def result_file(tmp_path):
    from fourfold.scoring import score_document

    result = score_document(
        DOC,
        FakeBackend(lambda t, p, c: ("agree", "disagree")[(p + c) % 2]),
        runs=3,
        seed=5,
        source="essay.txt",
    )
    path = tmp_path / "essay.json"
    path.write_text(json.dumps(result.to_dict()))
    return path


def test_plot_default_output_is_fourfold_png(result_file, tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    result = runner.invoke(cli, ["plot", str(result_file)])
    assert result.exit_code == 0, result.output
    assert (tmp_path / "fourfold.png").read_bytes().startswith(b"\x89PNG")


def test_plot_svg_by_extension_and_test_option(result_file, tmp_path):
    out = tmp_path / "p.svg"
    result = runner.invoke(
        cli, ["plot", str(result_file), "-o", str(out), "--test", "sapply"]
    )
    assert result.exit_code == 0, result.output
    assert b"<svg" in out.read_bytes()


def test_plot_several_files(result_file, tmp_path):
    out = tmp_path / "p.png"
    result = runner.invoke(
        cli, ["plot", str(result_file), str(result_file), "-o", str(out)]
    )
    assert result.exit_code == 0, result.output
    assert out.stat().st_size > 5000


def test_plot_rejects_old_collection_format(tmp_path):
    old = tmp_path / "old.json"
    old.write_text(
        json.dumps(
            {
                "collection": "c",
                "economic": 1,
                "social": 1,
                "progressive": 1,
                "answers": {},
            }
        )
    )
    result = runner.invoke(cli, ["plot", str(old), "-o", str(tmp_path / "p.png")])
    assert result.exit_code == 1
    assert "not a fourfold result" in result.stderr
    assert "Traceback" not in result.output
    assert not (tmp_path / "p.png").exists()


def test_plot_rejects_unknown_schema(result_file, tmp_path):
    data = json.loads(result_file.read_text())
    data["schema"] = 9
    result_file.write_text(json.dumps(data))
    result = runner.invoke(cli, ["plot", str(result_file), "-o", str(tmp_path / "p.png")])
    assert result.exit_code == 1
    assert "schema" in result.stderr


def test_plot_missing_file_fails_cleanly(tmp_path):
    result = runner.invoke(cli, ["plot", str(tmp_path / "nope.json")])
    assert result.exit_code == 1
    assert "Traceback" not in result.output


def test_plot_test_missing_from_result(tmp_path):
    from fourfold.scoring import score_document

    r = score_document(DOC, FakeBackend(), tests=("compass",), runs=2, seed=1)
    path = tmp_path / "c.json"
    path.write_text(json.dumps(r.to_dict()))
    result = runner.invoke(
        cli, ["plot", str(path), "--test", "sapply", "-o", str(tmp_path / "p.png")]
    )
    assert result.exit_code == 1
    assert "sapply" in result.stderr


def test_score_sapply_only_with_inline_plot(backend, doc, tmp_path):
    png = tmp_path / "s.png"
    result = runner.invoke(
        cli,
        [
            "score",
            str(doc),
            "--model",
            "m",
            "--tests",
            "sapply",
            "--runs",
            "2",
            "--plot",
            str(png),
        ],
    )
    assert result.exit_code == 0, result.output
    assert png.read_bytes().startswith(b"\x89PNG")


# schema 2: summary table, null axes


def test_score_prints_a_summary_table_on_stderr(backend, doc):
    result = runner.invoke(
        cli, ["score", str(doc), "--model", "m", "--runs", "2", "--tests", "compass"]
    )
    assert result.exit_code == 0, result.output
    json.loads(result.stdout)
    assert "economic" in result.stderr
    assert "social" in result.stderr
    assert "evidence" in result.stderr.lower()
    assert "range" in result.stderr.lower()
    data = json.loads(result.stdout)["tests"]["compass"]["axes"]["economic"]
    low, high = data["range"]
    assert f"{data['mean']:+.1f}" in result.stderr
    assert f"{low:+.1f} to {high:+.1f}" in result.stderr
    assert f"{data['evidence_share']:.0%}" in result.stderr


def test_summary_says_not_enough_evidence_for_a_null_axis(doc, monkeypatch):
    silent = FakeBackend(lambda t, p, c: "not_stated")
    monkeypatch.setattr(cli_module, "make_backend", lambda *a, **k: silent)
    result = runner.invoke(
        cli,
        ["score", str(doc), "--model", "m", "--runs", "2", "--tests", "compass"]
        + ["--methods", "questionnaire"],
    )
    assert result.exit_code == 0, result.output
    assert "not enough evidence" in result.stderr
    data = json.loads(result.stdout)
    assert data["tests"]["compass"]["axes"]["economic"]["mean"] is None


def test_summary_greys_an_axis_below_the_floor_and_keeps_its_numbers():
    from fakes import DOC as _DOC  # noqa: F401
    from rich.console import Console

    from fourfold.scoring import score_document

    result = score_document(DOC, FakeBackend(), tests=("compass",), runs=2, seed=1)
    data = result.to_dict()
    data["tests"]["compass"]["axes"]["economic"].update(
        evidence_share=0.08, thin=True, low_confidence=True
    )
    from fourfold.scoring import DocumentResult

    loaded = DocumentResult.from_dict(data)
    mean = loaded.tests["compass"].axes["economic"].mean
    console = Console(width=120, record=True, force_terminal=False)
    console.print(cli_module._summary(loaded))
    text = console.export_text()
    row = next(line for line in text.splitlines() if " economic " in line)
    assert f"{mean:+.1f}" in row and "below the evidence floor" in row
    other = next(line for line in text.splitlines() if " social " in line)
    assert "below the evidence floor" not in other


def test_agreement_lines_say_not_compared_for_an_axis_with_no_point():
    from dataclasses import replace

    from fourfold.scoring import DocumentResult
    from fourfold.scoring.direct import score_direct
    from tests.fakes import FakeDirectBackend

    base = FakeBackend(lambda t, p, c: "agree")
    from fourfold.scoring import score_document

    result = score_document(DOC, base, tests=("compass",), runs=2, seed=1)
    data = result.to_dict()
    data["tests"]["compass"]["axes"]["economic"].update(evidence_share=0.05, thin=True)
    result = DocumentResult.from_dict(data)
    direct = score_direct(
        DOC, FakeDirectBackend(lambda p, i, t: 70), tests=("compass",), seed=1
    )
    result = replace(result, methods={"direct": direct})
    lines = cli_module._agreement_lines(result)
    assert any("economic not compared" in line for line in lines)


def test_score_plot_is_skipped_with_a_note_when_nothing_can_be_drawn(
    doc, tmp_path, monkeypatch
):
    silent = FakeBackend(lambda t, p, c: "not_stated")
    monkeypatch.setattr(cli_module, "make_backend", lambda *a, **k: silent)
    png = tmp_path / "p.png"
    result = runner.invoke(
        cli,
        ["score", str(doc), "--model", "m", "--runs", "1", "--plot", str(png)]
        + ["--methods", "questionnaire"],
    )
    assert result.exit_code == 0, result.output
    assert "not plotted" in result.stderr.lower()
    assert not png.exists()
    json.loads(result.stdout)


@pytest.fixture
def null_result_file(tmp_path):
    from fourfold.scoring import score_document

    r = score_document(
        DOC,
        FakeBackend(lambda t, p, c: "not_stated"),
        runs=2,
        seed=1,
        source="silent.txt",
    )
    path = tmp_path / "silent.json"
    path.write_text(json.dumps(r.to_dict()))
    return path


def test_plot_says_on_stderr_which_file_has_no_point(
    result_file, null_result_file, tmp_path
):
    out = tmp_path / "p.png"
    result = runner.invoke(
        cli, ["plot", str(result_file), str(null_result_file), "-o", str(out)]
    )
    assert result.exit_code == 0, result.output
    assert "silent.txt" in result.stderr
    assert "not enough evidence" in result.stderr
    assert out.read_bytes().startswith(b"\x89PNG")


def test_plot_with_no_plottable_point_fails_without_a_chart(null_result_file, tmp_path):
    out = tmp_path / "p.png"
    result = runner.invoke(cli, ["plot", str(null_result_file), "-o", str(out)])
    assert result.exit_code == 1
    assert "enough evidence" in result.stderr
    assert "Traceback" not in result.output
    assert not out.exists()


def test_plot_rejects_old_schema_with_a_clear_message(result_file, tmp_path):
    data = json.loads(result_file.read_text())
    data["schema"] = 1
    result_file.write_text(json.dumps(data))
    result = runner.invoke(cli, ["plot", str(result_file), "-o", str(tmp_path / "p.png")])
    assert result.exit_code == 1
    assert "schema 1" in result.stderr


def test_nothing_plotted_note_is_printed_even_when_quiet(doc, tmp_path, monkeypatch):
    silent = FakeBackend(lambda t, p, c: "not_stated")
    monkeypatch.setattr(cli_module, "make_backend", lambda *a, **k: silent)
    png = tmp_path / "p.png"
    result = runner.invoke(
        cli,
        ["score", str(doc), "--model", "m", "--runs", "1", "--quiet", "--plot", str(png)]
        + ["--methods", "questionnaire"],
    )
    assert result.exit_code == 0, result.output
    assert "not plotted" in result.stderr.lower()
    assert "Reading" not in result.stderr
    assert not png.exists()


def test_plot_runs_flag_draws_the_run_cloud_and_default_does_not(result_file, tmp_path):
    means = tmp_path / "means.svg"
    cloud = tmp_path / "cloud.svg"
    assert runner.invoke(cli, ["plot", str(result_file), "-o", str(means)]).exit_code == 0
    shown = runner.invoke(cli, ["plot", str(result_file), "-o", str(cloud), "--runs"])
    assert shown.exit_code == 0, shown.output
    assert 'id="range-box' not in means.read_text()
    assert 'id="range-box' in cloud.read_text()
    assert "--runs" in means.read_text()


def test_score_plot_runs_flag_is_separate_from_the_run_count(backend, doc, tmp_path):
    png = tmp_path / "p.png"
    plain = tmp_path / "plain.png"
    args = ["score", str(doc), "--model", "m", "--runs", "2", "--tests", "compass"]
    assert runner.invoke(cli, [*args, "--plot", str(plain)]).exit_code == 0
    result = runner.invoke(cli, [*args, "--plot", str(png), "--plot-runs"])
    assert result.exit_code == 0, result.output
    assert png.read_bytes() != plain.read_bytes()


@pytest.mark.parametrize("harness", ["claude", "codex"])
def test_harness_defaults_to_questionnaire_and_says_so(both, prose, harness):
    result = runner.invoke(
        cli, ["score", str(prose), "--harness", harness, "--runs", "1"]
    )
    assert result.exit_code == 0, result.output
    assert both.direct_prompts == []
    data = json.loads(result.stdout)
    assert data["schema"] == 2 and "methods" not in data
    lines = [ln for ln in result.stderr.splitlines() if "Direct placement" in ln]
    assert len(lines) == 1
    assert "--methods questionnaire,direct" in lines[0]
    assert "skipped" in lines[0]


def test_harness_with_explicit_methods_runs_direct_and_prints_no_skip_line(both, prose):
    result = runner.invoke(
        cli,
        ["score", str(prose), "--harness", "claude", "--runs", "1"]
        + ["--methods", "questionnaire,direct"],
    )
    assert result.exit_code == 0, result.output
    assert len(both.direct_prompts) == 90
    assert "skipped" not in result.stderr
    assert json.loads(result.stdout)["schema"] == 3


def test_harness_with_explicit_questionnaire_prints_no_skip_line(both, prose):
    result = runner.invoke(
        cli,
        ["score", str(prose), "--harness", "claude", "--runs", "1"]
        + ["--methods", "questionnaire"],
    )
    assert result.exit_code == 0, result.output
    assert "skipped" not in result.stderr


def test_api_backend_keeps_both_methods_by_default_without_skip_line(both, prose):
    result = runner.invoke(cli, ["score", str(prose), "--model", "m", "--runs", "1"])
    assert result.exit_code == 0, result.output
    assert len(both.direct_prompts) == 90
    assert "skipped" not in result.stderr


def test_plot_mixed_schema_2_and_3_files_draws_both_methods(result_file, tmp_path):
    sample = Path(__file__).parent / "data" / "sample-both-methods.json"
    out = tmp_path / "mixed.svg"
    result = runner.invoke(
        cli, ["plot", str(result_file), str(sample), "-o", str(out), "--runs"]
    )
    assert result.exit_code == 0, result.output
    svg = out.read_text()
    assert "direct-point" in svg
    assert svg.count('id="direct-point') == 1  # only the schema 3 file has one

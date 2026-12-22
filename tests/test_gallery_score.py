"""The gallery scoring driver (a fake backend, no network, no key)."""

import importlib.util
import json
from pathlib import Path

import pytest

from fourfold.backends.base import BackendError
from tests.test_cli import BothBackend

SCRIPT = Path(__file__).parent.parent / "scripts" / "gallery" / "score.py"
spec = importlib.util.spec_from_file_location("gallery_score", SCRIPT)
score = importlib.util.module_from_spec(spec)
spec.loader.exec_module(score)

BODY = "Taxes should fall for all. " * 40


def entry(id_="toy", **extra):
    base = {
        "id": id_,
        "group": "classic",
        "title": "On Liberty",
        "author": "John Stuart Mill",
        "outlet": "Project Gutenberg edition",
        "date": "1859",
        "link": "https://example.org/x",
        "license": "public-domain",
        "expected": None,
        "why": "because",
        "urls": [f"https://example.org/{id_}.txt"],
        "hide": [],
    }
    base.update(extra)
    return base


# source names


def test_source_name_classic_uses_author_surname_and_title():
    assert score.source_name(entry()) == "Mill: On Liberty"


def test_source_name_prefers_the_short_title():
    e = entry(group="modern", outlet="Reason", short_title="Billionaire tax")
    assert score.source_name(e) == "Reason: Billionaire tax"


def test_index_model_drops_the_backend_prefix():
    row = score.index_row(
        entry(),
        {
            "model": "openai-compat / claude-haiku-5-5",
            "tests": {
                "compass": {"axes": {"economic": {"mean": 1}, "social": {"mean": 2}}}
            },
        },
        "2026-12-22",
    )
    assert row["model"] == "claude-haiku-5-5"


def test_source_name_modern_uses_outlet_and_cuts_at_a_word():
    e = entry(
        group="modern",
        outlet="Reason",
        title="'Billionaire' tax is a bait-and-switch to gouge the middle class",
    )
    name = score.source_name(e)
    # The brief's example is 43 characters; the 40 cap wins and cuts at a word.
    assert name == "Reason: Billionaire tax is a"


def test_source_name_has_no_trailing_punctuation_and_fits():
    e = entry(
        group="modern", outlet="The Atlantic", title="One two three, four five six seven"
    )
    name = score.source_name(e)
    assert len(name) <= 40
    assert not name.endswith((",", ".", ":", ";", "-", " "))


# text resolution


def fake_extract(table):
    def run(location):
        if location in table:
            value = table[location]
            if isinstance(value, Exception):
                raise value
            return type("Doc", (), {"text": value})()
        raise OSError("no such thing: " + location)

    return run


def test_texts_dir_beats_url(tmp_path, monkeypatch):
    (tmp_path / "toy.txt").write_text("from the folder")
    monkeypatch.setattr(
        score, "extract", fake_extract({"https://example.org/toy.txt": "from the web"})
    )
    text, source = score.resolve_text(entry(), tmp_path, 50000)
    assert text == "from the folder"
    assert source == "dir file toy.txt"


def test_pdf_in_texts_dir_goes_through_extract(tmp_path, monkeypatch):
    pdf = tmp_path / "toy.pdf"
    pdf.write_bytes(b"%PDF")
    monkeypatch.setattr(score, "extract", fake_extract({str(pdf): "pdf text"}))
    text, source = score.resolve_text(entry(), tmp_path, 50000)
    assert text == "pdf text"
    assert source == "dir file toy.pdf"


def test_url_is_used_when_the_folder_has_no_file(tmp_path, monkeypatch):
    monkeypatch.setattr(
        score, "extract", fake_extract({"https://example.org/toy.txt": "web"})
    )
    assert score.resolve_text(entry(), tmp_path, 50000) == ("web", "url")


def test_failed_fetch_is_pending_not_an_error(monkeypatch):
    monkeypatch.setattr(score, "extract", fake_extract({}))
    assert score.resolve_text(entry(), None, 50000) == (None, "pending")


def test_start_marker_gutenberg_trim_and_chars(monkeypatch):
    raw = "head\n*** START OF X ***\nfront matter\nCHAPTER ONE\nbody body body\n*** END OF X ***\nlicence"
    monkeypatch.setattr(
        score, "extract", fake_extract({"https://example.org/toy.txt": raw})
    )
    text, _ = score.resolve_text(entry(start_marker="CHAPTER ONE"), None, 50000)
    assert text == "CHAPTER ONE\nbody body body\n"
    short, _ = score.resolve_text(entry(start_marker="CHAPTER ONE"), None, 7)
    assert short == "CHAPTER"


def test_end_marker_and_web_markup_are_cut(monkeypatch):
    raw = (
        "nav [Menu](https://x.example/menu)\n![pic](https://x.example/p.png)\n"
        "BODY starts. It cites [a study](https://x.example/s) and *more*.\n"
        "[Share on Facebook](https://x.example/f)\nfooter"
    )
    monkeypatch.setattr(
        score, "extract", fake_extract({"https://example.org/toy.txt": raw})
    )
    text, _ = score.resolve_text(
        entry(start_marker="BODY starts", end_marker="[Share on Facebook"), None, 50000
    )
    assert text == "BODY starts. It cites a study and *more*.\n"


# copyright trimming


def result_with(quote, sample, extra=None):
    data = {
        "source": "x",
        "tests": {
            "compass": {
                "propositions": [{"id": 0, "text": "A statement.", "quote": quote}]
            }
        },
        "methods": {
            "direct": {
                "samples": [{"prompt": "economic", "id": 1, "text": sample, "score": 3}]
            }
        },
    }
    if extra:
        data["extra"] = extra
    return data


def test_copyright_trim_cuts_quotes_and_samples_at_a_word():
    long = "word " * 100
    data = score.trim_copyrighted(result_with(long, long))
    quote = data["tests"]["compass"]["propositions"][0]["quote"]
    sample = data["methods"]["direct"]["samples"][0]["text"]
    for cut in (quote, sample):
        assert len(cut) <= 200 and cut.endswith("...") and not cut.endswith(" ...")
    assert not quote[:-3].endswith(" ") and quote[:-3].split(" ")[-1] == "word"


def test_copyright_trim_keeps_short_strings_and_null_quotes():
    data = score.trim_copyrighted(result_with(None, "short"))
    assert data["tests"]["compass"]["propositions"][0]["quote"] is None
    assert data["methods"]["direct"]["samples"][0]["text"] == "short"


def test_copyright_trim_keeps_only_the_extreme_direct_samples():
    data = result_with("q", "s")
    data["methods"]["direct"]["samples"] = [
        {"prompt": p, "id": i, "text": f"{p} {i}", "score": i * 10}
        for p in ("economic", "authority")
        for i in range(8)
    ]
    kept = score.trim_copyrighted(data)["methods"]["direct"]["samples"]
    for p in ("economic", "authority"):
        scores = sorted(s["score"] for s in kept if s["prompt"] == p)
        assert scores == [0, 10, 60, 70]


def test_copyright_assert_fails_loudly_on_any_long_string():
    data = score.trim_copyrighted(result_with("q", "s", extra="x" * 241))
    with pytest.raises(ValueError, match="241"):
        score.check_short_strings(data)
    score.check_short_strings(
        score.trim_copyrighted(result_with("q", "s", extra="x" * 240))
    )


# the run

TEXT_A = "Taxes should fall for all. " * 40
TEXT_B = "Zed Quux says the state must command the press. " * 40


class CountingBackend(BothBackend):
    """BothBackend that records token usage, one prompt token per call."""

    def __init__(self, fail_after=None, error=None):
        super().__init__()
        self.usage = {"calls": 0, "prompt_tokens": 0, "completion_tokens": 0}
        self.fail_after = fail_after
        self.error = error or BackendError("usage limit reached")

    def _raw_json(self, prompt, response_model):
        if self.fail_after is not None and self.usage["calls"] >= self.fail_after:
            raise self.error
        self.usage["calls"] += 1
        self.usage["prompt_tokens"] += 1
        return super()._raw_json(prompt, response_model)


@pytest.fixture
def run(tmp_path, monkeypatch):
    """Run main() on a tmp manifest with a fake backend; returns a callable."""

    def go(entries, table, backend=None, *argv):
        manifest = tmp_path / "gallery.json"
        manifest.write_text(json.dumps({"entries": entries}))
        monkeypatch.setattr(score, "MANIFEST", manifest)
        monkeypatch.setattr(score, "extract", fake_extract(table))
        fake = backend or CountingBackend()
        made = []
        monkeypatch.setattr(score, "make_backend", lambda *a, **k: made.append(a) or fake)
        out = tmp_path / "out"
        ledger = tmp_path / "ledger.json"
        code = score.main(
            [
                "--out",
                str(out),
                "--ledger",
                str(ledger),
                "--runs",
                "1",
                "--price-in",
                "1000",
                "--price-out",
                "0",
                *argv,
            ]
        )
        return code, out, ledger, fake, made

    return go


def toy_entries():
    return [
        entry("alpha", urls=["https://example.org/a"]),
        entry(
            "beta",
            group="modern",
            topic="Taxes",
            side="for",
            outlet="Reason",
            title="Why not",
            license="copyright",
            urls=["https://example.org/b"],
            hide=["Zed Quux", "Quux"],
        ),
    ]


TABLE = {"https://example.org/a": TEXT_A, "https://example.org/b": TEXT_B}


def test_dry_run_prints_sources_and_builds_no_backend(run, capsys):
    code, out, _, _, made = run(
        toy_entries(), {"https://example.org/a": TEXT_A}, None, "--dry-run"
    )
    text = capsys.readouterr().out
    assert code == 0 and made == []
    assert text.startswith("HOME=")
    assert f"alpha | url | {len(TEXT_A)}" in text
    assert "beta | pending" in text
    assert not out.exists()


def test_scores_and_writes_result_files_and_index_in_manifest_order(run):
    code, out, _, fake, _ = run(toy_entries(), TABLE)
    assert code == 0
    alpha = json.loads((out / "alpha.json").read_text())
    assert alpha["source"] == "Mill: On Liberty"
    assert "direct" in alpha["methods"]
    index = json.loads((out / "index.json").read_text())["examples"]
    assert [e["id"] for e in index] == ["alpha", "beta"]
    first, second = index
    assert (
        first["file"] == "alpha.json"
        and first["model"] == alpha["model"].split(" / ")[-1]
    )
    assert "topic" not in first and "side" not in first
    assert second["topic"] == "Taxes" and second["side"] == "for"
    assert set(first["quadrant"]) == {"economic", "social"}
    assert first["scored_on"] == score.today()
    assert (
        alpha["tests"]["compass"]["axes"]["economic"]["mean"]
        == first["quadrant"]["economic"]
    )


def test_hidden_names_never_reach_the_model(run):
    _, _, _, fake, _ = run(toy_entries(), TABLE)
    assert "Quux" not in "".join(fake.prompts + fake.direct_prompts)


def test_pending_entry_does_not_abort_the_run(run, capsys):
    code, out, _, _, _ = run(toy_entries(), {"https://example.org/b": TEXT_B})
    assert code == 0
    assert "alpha: text pending" in capsys.readouterr().out
    assert not (out / "alpha.json").exists() and (out / "beta.json").exists()
    assert [
        e["id"] for e in json.loads((out / "index.json").read_text())["examples"]
    ] == ["beta"]


def test_only_selects_entries(run):
    _, out, _, _, _ = run(toy_entries(), TABLE, None, "--only", "beta")
    assert not (out / "alpha.json").exists() and (out / "beta.json").exists()


def test_copyright_entry_is_trimmed_and_public_domain_is_not(run, monkeypatch):
    original = score.trim_copyrighted
    seen = []
    monkeypatch.setattr(
        score, "trim_copyrighted", lambda d: seen.append(d["source"]) or original(d)
    )
    run(toy_entries(), TABLE)
    assert seen == ["Reason: Why not"]


def test_over_long_string_in_a_copyright_result_writes_nothing(run, monkeypatch, capsys):
    monkeypatch.setattr(score, "trim_copyrighted", lambda d: {**d, "extra": "x" * 300})
    code, out, _, _, _ = run(toy_entries(), TABLE, None, "--only", "beta")
    assert code != 0
    assert not (out / "beta.json").exists()


def test_first_only_stops_after_the_first_scored_entry(run):
    _, out, ledger, _, _ = run(toy_entries(), TABLE, None, "--first-only")
    assert (out / "alpha.json").exists() and not (out / "beta.json").exists()
    rows = json.loads(ledger.read_text())
    assert [r["id"] for r in rows] == ["alpha"] and rows[0]["usd"] > 0


def test_ledger_is_read_and_appended(run, tmp_path):
    (tmp_path / "ledger.json").write_text(json.dumps([{"id": "old", "usd": 0.5}]))
    _, _, ledger, _, _ = run(toy_entries(), TABLE)
    assert [r["id"] for r in json.loads(ledger.read_text())] == ["old", "alpha", "beta"]


def test_cap_counts_the_ledger_and_stops_before_an_entry(run, tmp_path, capsys):
    (tmp_path / "ledger.json").write_text(json.dumps([{"id": "old", "usd": 5.0}]))
    code, out, _, fake, _ = run(toy_entries(), TABLE, None, "--max-cost", "5")
    assert code == 0 and fake.usage["calls"] == 0
    assert not out.exists() or not (out / "alpha.json").exists()
    assert "stopping" in capsys.readouterr().out


def test_cap_stops_when_the_largest_cost_seen_would_pass_it(run, tmp_path):
    _, _, ledger, _, _ = run(toy_entries(), TABLE, None, "--first-only")
    cost = json.loads(ledger.read_text())[0]["usd"]
    ledger.unlink()
    _, out, ledger, _, _ = run(toy_entries(), TABLE, None, "--max-cost", str(cost * 1.5))
    assert (out / "alpha.json").exists() and not (out / "beta.json").exists()


def test_backend_error_stops_the_run_and_writes_nothing_for_that_entry(run, capsys):
    backend = CountingBackend(
        fail_after=3, error=BackendError("usage limit reached sk-abcdefghijklmnop")
    )
    code, out, _, _, _ = run(toy_entries(), TABLE, backend)
    captured = capsys.readouterr()
    assert code != 0
    assert "usage limit reached" in captured.out + captured.err
    assert "sk-abcdefghijklmnop" not in captured.out + captured.err
    assert not (out / "alpha.json").exists() and not (out / "beta.json").exists()


def test_unexpected_backend_exception_also_stops(run):
    backend = CountingBackend(fail_after=2, error=RuntimeError("boom"))
    code, out, _, _, _ = run(toy_entries(), TABLE, backend)
    assert code != 0 and not (out / "alpha.json").exists()


def test_existing_scored_on_is_kept_for_files_not_rewritten(run, tmp_path):
    _, out, _, _, _ = run(toy_entries(), TABLE)
    index_path = out / "index.json"
    data = json.loads(index_path.read_text())
    data["examples"][0]["scored_on"] = "2026-01-01"
    index_path.write_text(json.dumps(data))
    run(toy_entries(), TABLE, None, "--only", "beta")
    kept = json.loads(index_path.read_text())["examples"]
    assert kept[0]["id"] == "alpha" and kept[0]["scored_on"] == "2026-01-01"
    assert kept[1]["scored_on"] == score.today()


def test_no_key_flag_exists():
    with pytest.raises(SystemExit):
        score.main(["--api-key", "x", "--dry-run"])

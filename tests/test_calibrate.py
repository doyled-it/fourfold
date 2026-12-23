"""The calibration script's verdict rules (no model is called)."""

import importlib.util
import json
from pathlib import Path

SCRIPT = Path(__file__).parent.parent / "scripts" / "calibrate.py"
spec = importlib.util.spec_from_file_location("calibrate", SCRIPT)
calibrate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(calibrate)

NONE = {"mean": None}
SOME = {"mean": 1.0}


def test_quadrant_names_and_missing_means():
    assert calibrate.quadrant(1.0, 1.0) == "auth-right"
    assert calibrate.quadrant(-1.0, -1.0) == "lib-left"
    assert calibrate.quadrant(None, 1.0) == "not enough evidence"
    assert calibrate.quadrant(1.0, None) == "not enough evidence"


def test_verdicts():
    both = {"economic": SOME, "social": SOME}
    empty = {"economic": NONE, "social": NONE}
    assert calibrate.verdict(None, "lib-left", both) == "n/a"
    assert calibrate.verdict("lib-left", "lib-left", both) == "PASS"
    assert calibrate.verdict("lib-left", "auth-left", both) == "FAIL"
    # A quadrant anchor with no mean fails: the result says not enough evidence.
    assert calibrate.verdict("lib-left", "not enough evidence", empty) == "FAIL"
    assert (
        calibrate.verdict("not_enough_evidence", "not enough evidence", empty) == "PASS"
    )
    assert calibrate.verdict("not_enough_evidence", "lib-left", both) == "FAIL"
    mixed = {"economic": SOME, "social": NONE}
    assert (
        calibrate.verdict("not_enough_evidence", "not enough evidence", mixed) == "FAIL"
    )


def test_an_axis_below_the_evidence_floor_places_nothing():
    hidden = {"mean": 2.0, "not_enough_evidence": True}
    assert calibrate.point(hidden) is None
    assert calibrate.point({"mean": 2.0, "not_enough_evidence": False}) == 2.0
    assert calibrate.point(NONE) is None
    both = {"economic": hidden, "social": SOME}
    assert (
        calibrate.verdict("not_enough_evidence", "not enough evidence", both) == "FAIL"
    )
    assert (
        calibrate.verdict(
            "not_enough_evidence", "not enough evidence", {"a": hidden, "b": hidden}
        )
        == "PASS"
    )


def test_relative_urls_resolve_to_the_manifest_folder():
    assert calibrate.resolve("https://example.org/x") == "https://example.org/x"
    local = Path(calibrate.resolve("control-recipe.txt"))
    assert local.parent == calibrate.MANIFEST.parent and local.exists()


def test_manifest_anchors_have_known_expectations_and_hide_lists():
    anchors = json.loads(calibrate.MANIFEST.read_text())["anchors"]
    for a in anchors:
        assert a["expected"] in (
            None,
            "not_enough_evidence",
            "auth-left",
            "auth-right",
            "lib-left",
            "lib-right",
        )
        assert isinstance(a.get("hide", []), list)
    assert any(a["expected"] == "not_enough_evidence" for a in anchors)


def test_formatting_handles_null_means_and_ranges():
    assert calibrate.fmt({"mean": None, "spread": None}) == "none"
    assert calibrate.fmt({"mean": 1.234, "spread": None}) == "1.23 (n/a)"
    assert calibrate.fmt({"mean": 1.234, "spread": 0.5}) == "1.23 (0.50)"
    assert calibrate.fmt_range({"range": None}) == "none"
    assert calibrate.fmt_range({"range": [-1.04, 3.0]}) == "-1.0..3.0"


def test_direct_mode_prints_a_table_and_writes_the_result(tmp_path, monkeypatch, capsys):
    from tests.fakes import FakeDirectBackend

    text = (
        "Taxes should fall for everyone. " * 30
        + "The state must command the press. " * 30
    )
    anchors = {
        "anchors": [
            {"id": "toy", "expected": "auth-right", "urls": [], "hide": []},
        ]
    }
    manifest = tmp_path / "anchors.json"
    manifest.write_text(json.dumps(anchors))
    monkeypatch.setattr(calibrate, "MANIFEST", manifest)
    monkeypatch.setattr(calibrate, "load_text", lambda anchor, chars: text)
    backend = FakeDirectBackend(lambda prompt, pid, t: 90)
    monkeypatch.setattr(calibrate, "make_backend", lambda *a: backend)

    code = calibrate.main(
        ["--methods", "direct", "--tests", "compass", "--out", str(tmp_path / "out")]
    )
    out = capsys.readouterr().out
    assert code == 0
    assert "direct placement (compass social scale: authority)" in out
    assert "toy | compass | auth-right | auth-right" in out
    assert (tmp_path / "out" / "toy.direct.json").exists()


def test_compass_social_option_swaps_the_scale(tmp_path, monkeypatch, capsys):
    from tests.fakes import FakeDirectBackend

    manifest = tmp_path / "anchors.json"
    manifest.write_text(
        json.dumps({"anchors": [{"id": "toy", "expected": None, "urls": [], "hide": []}]})
    )
    monkeypatch.setattr(calibrate, "MANIFEST", manifest)
    monkeypatch.setattr(
        calibrate, "load_text", lambda a, c: "Taxes should fall for all. " * 40
    )
    seen = []
    backend = FakeDirectBackend(lambda prompt, pid, t: seen.append(prompt) or 50)
    monkeypatch.setattr(calibrate, "make_backend", lambda *a: backend)
    calibrate.main(
        [
            "--methods",
            "direct",
            "--tests",
            "compass",
            "--compass-social",
            "cultural",
            "--out",
            str(tmp_path / "out"),
        ]
    )
    assert set(seen) == {"economic", "cultural"}


def test_both_methods_over_two_anchors(tmp_path, monkeypatch, capsys):
    from tests.test_cli import BothBackend

    manifest = tmp_path / "anchors.json"
    manifest.write_text(
        json.dumps(
            {
                "anchors": [
                    {"id": "one", "expected": None, "urls": [], "hide": []},
                    {"id": "two", "expected": None, "urls": [], "hide": []},
                ]
            }
        )
    )
    monkeypatch.setattr(calibrate, "MANIFEST", manifest)
    monkeypatch.setattr(
        calibrate, "load_text", lambda a, c: "Taxes should fall for all. " * 40
    )
    monkeypatch.setattr(calibrate, "make_backend", lambda *a: BothBackend())
    code = calibrate.main(
        [
            "--methods",
            "questionnaire,direct",
            "--tests",
            "compass",
            "--runs",
            "1",
            "--compass-social",
            "cultural",
            "--out",
            str(tmp_path / "out"),
        ]
    )
    out = capsys.readouterr().out
    assert code == 0
    assert "one | compass" in out and "two | compass" in out
    assert (tmp_path / "out" / "two.json").exists()


def test_variants_reword_or_reverse_the_scales():
    from fourfold.scoring import load_data

    data = load_data()
    prompts, axes = calibrate.variant_overrides("paraphrase", data)
    assert prompts["economic"].question != data.direct.prompts["economic"].question
    assert prompts["economic"].low == "Far left"
    assert axes["sapply"]["progressive"].sign == -1
    prompts, axes = calibrate.variant_overrides("flipped", data)
    assert prompts["economic"].low == "Extremely right"
    assert axes["compass"]["economic"].sign == -1
    assert axes["sapply"]["progressive"].sign == 1
    assert set(prompts) == set(data.direct.prompts)

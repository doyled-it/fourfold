"""Re-deriving the stored gallery results under the evidence floor (no scoring, no network)."""

import copy
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).parent.parent
EXAMPLES = ROOT / "web" / "public" / "examples"


def load_script(name):
    spec = importlib.util.spec_from_file_location(
        name, ROOT / "scripts" / "gallery" / f"{name}.py"
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


rederive = load_script("rederive")
score = load_script("score")


def thin_copy(tmp_path):
    """A stored result written before the floor: an axis with 5% evidence and no flag."""
    out = tmp_path / "examples"
    out.mkdir()
    data = json.loads((EXAMPLES / "mussolini-doctrine.json").read_text())
    axis = data["tests"]["compass"]["axes"]["economic"]
    axis.update(evidence_share=0.05, not_enough_evidence=False, thin=True)
    dax = data["methods"]["direct"]["tests"]["compass"]["axes"]["social"]
    dax.update(n_scored=3, not_enough_evidence=False)
    (out / "old.json").write_text(json.dumps(data, indent=2) + "\n")
    row = {"id": "old", "file": "old.json", "quadrant": {"economic": 2.0, "social": 3.0}}
    (out / "index.json").write_text(json.dumps({"examples": [row]}, indent=2) + "\n")
    return out, data


def test_hides_an_axis_below_the_floor_and_keeps_its_numbers(tmp_path):
    out, before = thin_copy(tmp_path)
    rederive.rederive(out)
    after = json.loads((out / "old.json").read_text())
    q = after["tests"]["compass"]["axes"]["economic"]
    assert q["not_enough_evidence"] is True
    assert q["mean"] == before["tests"]["compass"]["axes"]["economic"]["mean"]
    assert q["per_run"] == before["tests"]["compass"]["axes"]["economic"]["per_run"]
    assert any(
        "economic axis: not enough evidence" in r
        for r in after["tests"]["compass"]["reasons"]
    )
    d = after["methods"]["direct"]["tests"]["compass"]["axes"]["social"]
    assert d["not_enough_evidence"] is True


def test_changes_only_derived_fields(tmp_path):
    out, before = thin_copy(tmp_path)
    rederive.rederive(out)
    after = json.loads((out / "old.json").read_text())
    want = copy.deepcopy(before)
    # strip every field the floor may rewrite, then the rest must be identical
    for t in (want["tests"]["compass"], after["tests"]["compass"]):
        t.pop("reasons"), t.pop("low_confidence")
        for a in t["axes"].values():
            a.pop("not_enough_evidence"), a.pop("low_confidence")
    for r in (want["methods"]["direct"], after["methods"]["direct"]):
        t = r["tests"]["compass"]
        t.pop("reasons"), t.pop("low_confidence")
        for a in t["axes"].values():
            a.pop("not_enough_evidence"), a.pop("low_confidence")
    assert after == want


def test_index_quadrant_is_null_for_a_hidden_questionnaire_axis(tmp_path):
    out, _ = thin_copy(tmp_path)
    rederive.rederive(out)
    row = json.loads((out / "index.json").read_text())["examples"][0]
    assert row["quadrant"]["economic"] is None
    assert row["quadrant"]["social"] is not None


def test_running_twice_changes_nothing(tmp_path):
    out, _ = thin_copy(tmp_path)
    rederive.rederive(out)
    first = {p.name: p.read_text() for p in out.iterdir()}
    rederive.rederive(out)
    assert {p.name: p.read_text() for p in out.iterdir()} == first


def test_index_row_has_a_null_quadrant_for_a_hidden_axis():
    result = {
        "model": "m",
        "tests": {
            "compass": {
                "axes": {
                    "economic": {"mean": -5.3, "not_enough_evidence": True},
                    "social": {"mean": 2.0, "not_enough_evidence": False},
                }
            }
        },
    }
    row = score.index_row({"id": "x", "group": "classic"}, result, "2026-12-22")
    assert row["quadrant"] == {"economic": None, "social": 2.0}


def test_a_file_with_nothing_to_change_is_left_byte_identical(tmp_path):
    out = tmp_path / "examples"
    out.mkdir()
    raw = (EXAMPLES / "bakunin-god-and-the-state.json").read_text().rstrip("\n")
    (out / "bakunin.json").write_text(raw)  # no trailing newline, already derived
    assert rederive.rederive(out) == []
    assert (out / "bakunin.json").read_text() == raw

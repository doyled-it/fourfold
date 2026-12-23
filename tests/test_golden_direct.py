"""Pin the direct-placement splitter, aggregation and agreement to the golden file.

golden-direct.json is built by scripts/build_golden_direct.py with reference code
that does not import fourfold. The web scorer reads the same file.
"""

import json
from importlib import resources

import pytest

from fourfold.scoring.agreement import axis_agreement
from fourfold.scoring.data import load_data
from fourfold.scoring.direct import aggregate_axis
from fourfold.scoring.sentences import split_passages

GOLDEN = json.loads(
    resources.files("fourfold").joinpath("data/golden-direct.json").read_text("utf-8")
)
DATA = load_data()


def test_golden_matches_the_data_version():
    assert GOLDEN["data_version"] == DATA.version


@pytest.mark.parametrize("case", GOLDEN["splitter"], ids=lambda c: c["name"])
def test_splitter(case):
    assert split_passages(case["text"], DATA.direct.splitter) == case["passages"]


@pytest.mark.parametrize("case", GOLDEN["aggregate"], ids=lambda c: c["name"])
def test_aggregate(case):
    got = aggregate_axis(case["scores"], DATA, case["sign"])
    want = case["expected"]
    for key in (
        "n_scored",
        "n_passages",
        "thin",
        "low_confidence",
        "not_enough_evidence",
    ):
        assert getattr(got, key) == want[key], key
    for key in ("mean", "passage_sd", "evidence_share"):
        if want[key] is None:
            assert getattr(got, key) is None, key
        else:
            assert getattr(got, key) == pytest.approx(want[key], abs=1e-9), key
    if want["range"] is None:
        assert got.range is None
    else:
        assert got.range == pytest.approx(want["range"], abs=1e-9)


@pytest.mark.parametrize("case", GOLDEN["agreement"], ids=lambda c: c["name"])
def test_agreement(case):
    got = axis_agreement(
        case["a"], case["a_range"], case["b"], case["b_range"], case["min_gap"]
    )
    assert got == case["expected"]


def test_golden_covers_the_required_shapes():
    assert {c["expected"] for c in GOLDEN["agreement"]} == {
        "agree",
        "mixed",
        "disagree",
        "not_compared",
    }
    assert any(c["expected"]["not_enough_evidence"] for c in GOLDEN["aggregate"])
    assert any(len(c["passages"]) > 1 for c in GOLDEN["splitter"])
    assert any(c["passages"] == [] for c in GOLDEN["splitter"])


def test_golden_pins_both_sides_of_the_passage_floor():
    by_name = {c["name"]: c["expected"] for c in GOLDEN["aggregate"]}
    assert by_name["at the floor"]["not_enough_evidence"] is False
    assert by_name["one under the floor"]["not_enough_evidence"] is True
    assert by_name["one under the floor"]["mean"] is not None

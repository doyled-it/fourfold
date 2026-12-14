"""Pin the scoring formula with the shared data and golden files.

golden.json is built by scripts/build_golden.py with a separate reference
implementation. It holds the 13 recorded pfc-llm outputs (their stored scores),
uniform answers, and cases with not_stated and refused answers mixed in.
"""

import json
from importlib import resources
from pathlib import Path

import pytest

from fourfold.scoring import ScoreResult, load_data, score_answers

GOLDEN = json.loads(
    resources.files("fourfold").joinpath("data/golden.json").read_text(encoding="utf-8")
)
OUTPUTS = sorted(
    (Path(__file__).parent.parent / "data" / "sapply-outputs").glob("*.json")
)
OLD_LABELS = {
    "strongly agree": "strongly_agree",
    "agree": "agree",
    "disagree": "disagree",
    "strongly disagree": "strongly_disagree",
}


def test_data_validates_and_has_expected_shape():
    data = load_data()
    assert data.version == 1
    assert len(data.tests["compass"].propositions) == 62
    assert len(data.tests["sapply"].propositions) == 46
    for spec in data.tests.values():
        assert [p.id for p in spec.propositions] == list(range(len(spec.propositions)))
    assert load_data() is data  # cached


def test_answer_weights():
    scale = load_data().scale
    assert {a.id: a.weight for a in scale.answers} == {
        "strongly_agree": 1.0,
        "agree": 0.5,
        "disagree": -0.5,
        "strongly_disagree": -1.0,
    }
    assert scale.not_stated.weight is None
    assert scale.refused.weight is None


@pytest.mark.parametrize("case", GOLDEN, ids=lambda c: c["name"])
def test_golden(case):
    result = score_answers(case["test"], {int(k): v for k, v in case["answers"].items()})
    expected = case["expected"]
    assert result.scores["economic"] == pytest.approx(expected["economic"], abs=1e-9)
    assert result.scores["social"] == pytest.approx(expected["social"], abs=1e-9)
    if expected["progressive"] is None:
        assert "progressive" not in result.scores
    else:
        assert result.scores["progressive"] == pytest.approx(
            expected["progressive"], abs=1e-9
        )
    assert result.answered == expected["answered"]
    assert result.not_stated == expected["not_stated"]
    assert result.refused == expected["refused"]


def test_golden_covers_all_recorded_outputs_and_the_empty_axis():
    names = {c["name"] for c in GOLDEN}
    assert len(OUTPUTS) == 13
    for path in OUTPUTS:
        assert f"recorded {path.stem}" in names
    assert any(0 in c["expected"]["answered"].values() for c in GOLDEN)


@pytest.mark.parametrize("path", OUTPUTS, ids=lambda p: p.stem)
def test_recorded_sapply_outputs_reproduce(path):
    """Score the raw recorded answers and require pfc-llm's stored scores."""
    recorded = json.loads(path.read_text())
    answers = {
        i: OLD_LABELS[a["answer"].lower()] for i, a in enumerate(recorded["answers"])
    }
    result = score_answers("sapply", answers)
    assert result.scores["economic"] == pytest.approx(recorded["economic"], abs=1e-9)
    assert result.scores["social"] == pytest.approx(recorded["social"], abs=1e-9)
    assert result.scores["progressive"] == pytest.approx(
        recorded["progressive"], abs=1e-9
    )
    assert result.not_stated == 0
    assert result.refused == 0


def test_missing_propositions_count_as_not_stated():
    result = score_answers("compass", {})
    assert isinstance(result, ScoreResult)
    assert result.not_stated == 62
    assert result.scores == {"economic": 0.0, "social": 0.0}
    assert result.answered == {"economic": 0, "social": 0}


def test_not_stated_and_refused_do_not_move_the_score():
    base = {i: "agree" for i in range(46)}
    mixed = {**base, 0: "not_stated", 1: "refused"}
    plain = score_answers("sapply", base)
    result = score_answers("sapply", mixed)
    left_out = score_answers("sapply", {i: "agree" for i in range(2, 46)})
    assert result.not_stated == 1
    assert result.refused == 1
    assert result.scores == pytest.approx(left_out.scores)
    assert result.answered == left_out.answered
    assert result.answered["economic"] < plain.answered["economic"]


def test_unknown_test_proposition_or_answer_raises():
    with pytest.raises(ValueError, match="test"):
        score_answers("nope", {})
    with pytest.raises(ValueError, match="proposition"):
        score_answers("compass", {62: "agree"})
    with pytest.raises(ValueError, match="answer"):
        score_answers("compass", {0: "maybe"})

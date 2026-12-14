"""Pin the pfc-llm score formulas.

The 13 files under data/sapply-outputs are real pfc-llm runs: each holds the
model's answers and the scores the old classifier computed from them. Scoring
those answers again must reproduce the stored scores exactly.
"""

import json
from pathlib import Path

import pytest

from fourfold.propositions import ANSWER_MAP, COMPASS_PROPOSITIONS, SAPPLY_PROPOSITIONS
from fourfold.scoring import Algorithm, calculate_scores

OUTPUTS = sorted(
    (Path(__file__).parent.parent / "data" / "sapply-outputs").glob("*.json")
)


def _answers(label: str, count: int) -> list[dict]:
    return [{"answer": label}] * count


def test_recorded_outputs_exist():
    assert len(OUTPUTS) == 13


@pytest.mark.parametrize("path", OUTPUTS, ids=lambda p: p.stem)
def test_recorded_sapply_outputs_reproduce(path):
    recorded = json.loads(path.read_text())
    economic, social, progressive = calculate_scores(
        Algorithm.sapply, recorded["answers"]
    )
    assert economic == pytest.approx(recorded["economic"])
    assert social == pytest.approx(recorded["social"])
    assert progressive == pytest.approx(recorded["progressive"])


def test_answer_weights():
    assert ANSWER_MAP == {
        "strongly agree": 1.0,
        "agree": 0.5,
        "disagree": -0.5,
        "strongly disagree": -1.0,
    }


def test_proposition_counts():
    assert len(COMPASS_PROPOSITIONS) == 62
    assert len(SAPPLY_PROPOSITIONS) == 46


# Values below were computed with the pfc-llm classifier code at commit 1578019,
# from uniform answers to every proposition.
@pytest.mark.parametrize(
    ("label", "economic", "social"),
    [
        ("Strongly Agree", 2.0, 4.594594594594595),
        ("Agree", 1.0, 2.2972972972972974),
        ("Disagree", -1.0, -2.2972972972972974),
        ("Strongly Disagree", -2.0, -4.594594594594595),
    ],
)
def test_compass_uniform_answers_pinned(label, economic, social):
    result = calculate_scores(Algorithm.compass, _answers(label, 62))
    assert result[0] == pytest.approx(economic)
    assert result[1] == pytest.approx(social)
    assert result[2] is None


@pytest.mark.parametrize(
    ("label", "axis"),
    [
        ("Strongly Agree", 2 / 3),
        ("Agree", 1 / 3),
        ("Disagree", -1 / 3),
        ("Strongly Disagree", -2 / 3),
    ],
)
def test_sapply_uniform_answers_pinned(label, axis):
    result = calculate_scores(Algorithm.sapply, _answers(label, 46))
    assert result == (pytest.approx(axis), pytest.approx(axis), pytest.approx(0.0))


def test_answers_are_case_insensitive():
    lower = calculate_scores(Algorithm.sapply, _answers("agree", 46))
    title = calculate_scores(Algorithm.sapply, _answers("Agree", 46))
    assert lower == title


def test_no_answers_score_zero():
    assert calculate_scores(Algorithm.sapply, []) == (0.0, 0.0, 0.0)
    assert calculate_scores(Algorithm.compass, []) == (0.0, 0.0, None)


def test_unknown_algorithm_raises():
    with pytest.raises(NotImplementedError):
        calculate_scores("unknown", [])

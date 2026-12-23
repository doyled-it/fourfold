"""Pin the scoring formula with the shared data and golden files.

golden.json is built by scripts/build_golden.py with a separate reference
implementation. It holds the 13 recorded pfc-llm outputs (all stated, so the
stored scores must still come out), implied-only and mixed-basis cases, and
cases where an axis has no evidence and so has no score.
"""

import json
from importlib import resources
from pathlib import Path

import pytest

from fourfold.scoring import Judgement, ScoreResult, ScoringData, load_data, score_answers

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


def judgements(raw):
    return {int(k): Judgement(v["basis"], v["answer"]) for k, v in raw.items()}


def test_data_validates_and_has_expected_shape():
    data = load_data()
    assert data.version == 3
    assert len(data.tests["compass"].propositions) == 62
    assert len(data.tests["sapply"].propositions) == 46
    for spec in data.tests.values():
        assert [p.id for p in spec.propositions] == list(range(len(spec.propositions)))
    assert load_data() is data  # cached
    assert data.confidence.min_evidence_share == 0.4
    assert data.confidence.max_spread == 2.0
    assert data.confidence.range_z == 1.96


def test_evidence_floors_sit_below_the_thin_flags():
    data = load_data()
    assert data.confidence.min_evidence_floor == 0.2
    assert data.direct.min_scored_floor == 8
    assert data.confidence.min_evidence_floor < data.confidence.min_evidence_share
    assert data.direct.min_scored_floor < data.direct.min_scored


def test_a_floor_above_its_thin_flag_is_rejected():
    raw = json.loads(
        resources.files("fourfold").joinpath("data/fourfold-data.json").read_text("utf-8")
    )
    raw["confidence"]["min_evidence_floor"] = 0.5
    with pytest.raises(ValueError, match="floor"):
        ScoringData.model_validate(raw)
    raw["confidence"]["min_evidence_floor"] = 0.2
    raw["direct"]["min_scored_floor"] = 25
    with pytest.raises(ValueError, match="floor"):
        ScoringData.model_validate(raw)


def test_scale_has_four_answers_and_three_basis_levels_and_no_abstentions():
    scale = load_data().scale
    assert scale.weights == {
        "strongly_agree": 1.0,
        "agree": 0.5,
        "disagree": -0.5,
        "strongly_disagree": -1.0,
    }
    assert scale.basis_weights == {"stated": 1.0, "implied": 0.5, "not_addressed": 0.0}
    raw = json.loads(
        resources.files("fourfold").joinpath("data/fourfold-data.json").read_text("utf-8")
    )
    assert set(raw["scale"]) == {"answers", "basis"}


@pytest.mark.parametrize("case", GOLDEN, ids=lambda c: c["name"])
def test_golden(case):
    result = score_answers(case["test"], judgements(case["answers"]))
    assert set(result.axes) == set(case["expected"])
    for axis, want in case["expected"].items():
        got = result.axes[axis]
        if want["score"] is None:
            assert got.score is None
        else:
            assert got.score == pytest.approx(want["score"], abs=1e-9)
        assert got.evidence == want["evidence"]
        assert got.stated == want["stated"]
        assert got.implied == want["implied"]
        assert got.guessed == want["guessed"]


def test_golden_covers_the_required_shapes():
    names = " | ".join(c["name"] for c in GOLDEN)
    for word in (
        "recorded",
        "implied only",
        "mixed bases",
        "guessed-only",
        "zero answered",
    ):
        assert word in names
    scores = [a["score"] for c in GOLDEN for a in c["expected"].values()]
    assert None in scores and any(s is not None for s in scores)
    assert any(
        len({a["score"] is None for a in c["expected"].values()}) == 2 for c in GOLDEN
    )  # one axis with evidence, one without
    assert any(all(a["score"] is None for a in c["expected"].values()) for c in GOLDEN)


@pytest.mark.parametrize("path", OUTPUTS, ids=lambda p: p.stem)
def test_recorded_sapply_outputs_reproduce(path):
    """All-stated judgements must give the scores pfc-llm stored."""
    recorded = json.loads(path.read_text())
    answers = {
        i: Judgement("stated", OLD_LABELS[a["answer"].lower()])
        for i, a in enumerate(recorded["answers"])
    }
    result = score_answers("sapply", answers)
    for axis in ("economic", "social", "progressive"):
        assert result.axes[axis].score == pytest.approx(recorded[axis], abs=1e-9)
        assert result.axes[axis].guessed == 0


def test_missing_propositions_are_not_addressed_and_the_axes_have_no_score():
    result = score_answers("compass", {})
    assert isinstance(result, ScoreResult)
    assert result.scores == {"economic": None, "social": None}
    for axis in result.axes.values():
        assert axis.evidence == 0
        assert axis.guessed == axis.total > 0


def test_guessed_items_are_counted_but_never_move_the_score():
    stated = {i: Judgement("stated", "agree") for i in range(46)}
    base = score_answers("sapply", stated)
    guessed = {**stated, 0: Judgement("not_addressed", "strongly_disagree")}
    left_out = {i: j for i, j in stated.items() if i != 0}
    result = score_answers("sapply", guessed)
    assert result.scores == pytest.approx(score_answers("sapply", left_out).scores)
    assert result.axes["economic"].guessed == 1
    assert result.axes["economic"].evidence == base.axes["economic"].evidence - 1


def test_implied_items_count_half_weight():
    # One stated strongly_agree and one implied strongly_disagree on the same axis.
    spec = load_data().tests["compass"]
    ids = [p.id for p in spec.propositions if p.weights["economic"] == 1][:1]
    ids += [p.id for p in spec.propositions if p.weights["economic"] == 1][1:2]
    a, b = ids
    result = score_answers(
        "compass",
        {
            a: Judgement("stated", "strongly_agree"),
            b: Judgement("implied", "strongly_disagree"),
        },
    )
    # (1.0 * 1 * 1 + 0.5 * 1 * -1) / (1.0 + 0.5) * 10
    assert result.axes["economic"].score == pytest.approx(10 * 0.5 / 1.5)
    assert (result.axes["economic"].stated, result.axes["economic"].implied) == (1, 1)


def test_invalid_input_raises():
    with pytest.raises(ValueError, match="test"):
        score_answers("nope", {})
    with pytest.raises(ValueError, match="proposition"):
        score_answers("compass", {62: Judgement("stated", "agree")})
    with pytest.raises(ValueError, match="answer"):
        score_answers("compass", {0: Judgement("stated", "maybe")})
    with pytest.raises(ValueError, match="basis"):
        score_answers("compass", {0: Judgement("sure", "agree")})
    with pytest.raises(ValueError, match="needs an answer"):
        score_answers("compass", {0: Judgement("stated", None)})
    with pytest.raises(ValueError, match="needs an answer"):
        score_answers("compass", {0: Judgement("implied", None)})
    ok = score_answers("compass", {0: Judgement("not_addressed", None)})
    assert ok.axes["economic"].guessed == ok.axes["economic"].total


def test_data_file_with_an_axis_that_has_no_weighted_proposition_is_rejected():
    from fourfold.scoring.data import ScoringData

    raw = json.loads(
        resources.files("fourfold").joinpath("data/fourfold-data.json").read_text("utf-8")
    )
    for prop in raw["tests"]["compass"]["propositions"]:
        prop["weights"]["social"] = 0
    with pytest.raises(ValueError, match="no proposition with a non-zero weight"):
        ScoringData.model_validate(raw)

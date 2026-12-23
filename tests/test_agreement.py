"""How far two methods agree: per axis, then per quadrant."""

from types import SimpleNamespace

import pytest

from fourfold.scoring.agreement import (
    SAME_MODEL_NOTE,
    axis_agreement,
    compare_direct,
    quadrant_name,
    quadrant_sentence,
)

GAP = 3.0


@pytest.mark.parametrize(
    "a, a_range, b, b_range, want",
    [
        (4.0, [2.0, 6.0], 3.0, [2.5, 3.5], "agree"),
        (-4.0, [-6.0, -2.0], -2.5, [-3.0, -2.0], "agree"),
        (4.0, [3.0, 5.0], 1.0, [0.5, 1.5], "mixed"),  # same side, ranges apart
        (1.0, [-1.0, 3.0], -0.5, [-2.0, 1.0], "mixed"),  # straddling, small gap
        (2.0, [1.0, 3.0], -2.0, [-3.0, -1.0], "disagree"),  # opposite, ranges apart
        (2.0, [-3.0, 7.0], -2.0, [-6.0, 2.5], "disagree"),  # overlap, but gap 4
        (5.0, [-4.0, 9.0], -0.5, [-5.0, 4.0], "disagree"),  # overlap, gap 5.5
        (1.0, [-3.0, 5.0], -0.5, [-4.0, 3.0], "mixed"),  # overlap, gap 1.5
        (None, None, 3.0, [2.0, 4.0], "not_compared"),
        (3.0, [2.0, 4.0], None, None, "not_compared"),
        (None, None, None, None, "not_compared"),
        (0.0, [-1.0, 1.0], 3.0, [2.0, 4.0], "mixed"),
    ],
)
def test_axis_agreement(a, a_range, b, b_range, want):
    assert axis_agreement(a, a_range, b, b_range, GAP) == want


def test_opposite_sides_with_overlapping_ranges_disagree_only_on_a_large_gap():
    assert axis_agreement(3.0, [-1.0, 7.0], -1.0, [-5.0, 3.0], GAP) == "disagree"  # gap 4
    assert axis_agreement(1.0, [-1.0, 3.0], -1.0, [-3.0, 1.0], GAP) == "mixed"  # gap 2


def test_gap_threshold_is_inclusive():
    assert axis_agreement(1.5, [-5.0, 5.0], -1.5, [-5.0, 5.0], GAP) == "disagree"


def test_quadrant_names():
    assert quadrant_name(3.0, 2.0) == "authoritarian right"
    assert quadrant_name(-3.0, 2.0) == "authoritarian left"
    assert quadrant_name(3.0, -2.0) == "libertarian right"
    assert quadrant_name(-3.0, -2.0) == "libertarian left"
    assert quadrant_name(None, 1.0) is None
    assert quadrant_name(1.0, None) is None
    assert quadrant_name(0.0, 1.0) is None


def test_quadrant_sentences():
    same = quadrant_sentence(("authoritarian right"), ("authoritarian right"))
    assert same == "Both methods place this text in the authoritarian right quadrant."
    diff = quadrant_sentence("authoritarian right", "libertarian left")
    assert diff == (
        "The methods place this text in different quadrants: the questionnaire says "
        "authoritarian right, direct placement says libertarian left."
    )
    none = quadrant_sentence(None, "libertarian left")
    assert "cannot be compared" in none


def test_the_same_model_note_says_agreement_is_not_accuracy():
    assert "same model" in SAME_MODEL_NOTE and "not" in SAME_MODEL_NOTE


def _axis(mean, hidden=False):
    return SimpleNamespace(
        mean=mean, range=[mean - 1, mean + 1], not_enough_evidence=hidden
    )


def _result(q, d):
    test = lambda axes: SimpleNamespace(axes=axes)  # noqa: E731
    return SimpleNamespace(
        tests={"compass": test(q)},
        methods={"direct": SimpleNamespace(tests={"compass": test(d)})},
    )


def test_an_axis_below_the_floor_is_not_compared_even_though_it_has_numbers():
    result = _result(
        {"economic": _axis(-5.3, hidden=True), "social": _axis(2.0)},
        {"economic": _axis(-4.0), "social": _axis(2.5)},
    )
    got = compare_direct(result, GAP)["compass"]
    assert got.axes == {"economic": "not_compared", "social": "agree"}
    assert "cannot be compared" in got.quadrant


def test_a_hidden_direct_axis_is_not_compared_too():
    result = _result(
        {"economic": _axis(-5.0), "social": _axis(2.0)},
        {"economic": _axis(3.0, hidden=True), "social": _axis(2.5)},
    )
    assert compare_direct(result, GAP)["compass"].axes["economic"] == "not_compared"

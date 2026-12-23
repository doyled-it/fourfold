"""How far the questionnaire and direct placement agree.

Per axis the answer is one of four states, never a single score:

- agree: both methods have a score on the same side of zero and their ranges
  overlap.
- disagree: the scores are on opposite sides of zero and either the ranges do not
  overlap or the scores are at least ``direct.agreement.min_gap`` points apart.
- mixed: everything else (a score is exactly zero, same side but separate
  ranges, opposite sides but close).
- not_compared: a method has no point on the axis (no score, or not enough
  evidence). An axis with no point cannot agree or disagree.

Agreement is not accuracy: both methods use the same model.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from fourfold.scoring.point import has_point

AgreementState = Literal["agree", "mixed", "disagree", "not_compared"]

SAME_MODEL_NOTE = (
    "Both methods used the same model, so agreement does not show the placement "
    "is correct."
)


def _side(value: float) -> int:
    return (value > 0) - (value < 0)


def _point(axis) -> tuple[float | None, list[float] | None]:
    """The mean and range to compare: both None when the axis has no point."""
    if not has_point(axis):
        return None, None
    return axis.mean, axis.range


def axis_agreement(
    a: float | None,
    a_range: list[float] | None,
    b: float | None,
    b_range: list[float] | None,
    min_gap: float,
) -> AgreementState:
    if a is None or b is None or a_range is None or b_range is None:
        return "not_compared"
    side_a, side_b = _side(a), _side(b)
    if side_a == 0 or side_b == 0:
        return "mixed"
    overlap = a_range[0] <= b_range[1] and b_range[0] <= a_range[1]
    if side_a == side_b:
        return "agree" if overlap else "mixed"
    return "disagree" if (not overlap or abs(a - b) >= min_gap) else "mixed"


def quadrant_name(economic: float | None, social: float | None) -> str | None:
    """Economic below zero is left, social above zero is authoritarian."""
    if not economic or not social:  # None or exactly zero
        return None
    return (
        ("authoritarian" if social > 0 else "libertarian")
        + " "
        + ("right" if economic > 0 else "left")
    )


def quadrant_sentence(questionnaire: str | None, direct: str | None) -> str:
    if questionnaire is None or direct is None:
        return (
            "The quadrants cannot be compared: a method has no point, or a point "
            "of exactly zero, on an axis."
        )
    if questionnaire == direct:
        return f"Both methods place this text in the {questionnaire} quadrant."
    return (
        "The methods place this text in different quadrants: the questionnaire says "
        f"{questionnaire}, direct placement says {direct}."
    )


@dataclass(frozen=True)
class TestAgreement:
    __test__ = False  # not a pytest class

    axes: dict[str, AgreementState]
    quadrant: str | None  # a sentence; None when the test has no economic and social axes


def compare_direct(result, min_gap: float) -> dict[str, TestAgreement]:
    """Agreement for each test that both methods scored, from a ``DocumentResult``."""
    direct = result.methods.get("direct")
    out: dict[str, TestAgreement] = {}
    if direct is None:
        return out
    for key, test in result.tests.items():
        other = direct.tests.get(key)
        if other is None:
            continue
        axes = {
            axis: axis_agreement(*_point(a), *_point(other.axes[axis]), min_gap)
            for axis, a in test.axes.items()
            if axis in other.axes
        }
        sentence = None
        if "economic" in test.axes and "social" in test.axes:
            sentence = quadrant_sentence(
                quadrant_name(
                    _point(test.axes["economic"])[0], _point(test.axes["social"])[0]
                ),
                quadrant_name(
                    _point(other.axes["economic"])[0], _point(other.axes["social"])[0]
                ),
            )
        out[key] = TestAgreement(axes, sentence)
    return out

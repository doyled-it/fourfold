"""How far the questionnaire and direct placement agree.

Per axis the answer is one of three states, never a single score:

- agree: both methods have a score on the same side of zero and their ranges
  overlap.
- disagree: the scores are on opposite sides of zero and either the ranges do not
  overlap or the scores are at least ``direct.agreement.min_gap`` points apart.
- mixed: everything else (a method has no score, a score is exactly zero, same
  side but separate ranges, opposite sides but close).

Agreement is not accuracy: both methods use the same model.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

AgreementState = Literal["agree", "mixed", "disagree"]

SAME_MODEL_NOTE = (
    "Both methods used the same model, so agreement does not show the placement "
    "is correct."
)


def _side(value: float) -> int:
    return (value > 0) - (value < 0)


def axis_agreement(
    a: float | None,
    a_range: list[float] | None,
    b: float | None,
    b_range: list[float] | None,
    min_gap: float,
) -> AgreementState:
    if a is None or b is None or a_range is None or b_range is None:
        return "mixed"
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
            "The quadrants cannot be compared: a method has no score, or a score of "
            "exactly zero, on an axis."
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
            axis: axis_agreement(
                a.mean, a.range, other.axes[axis].mean, other.axes[axis].range, min_gap
            )
            for axis, a in test.axes.items()
            if axis in other.axes
        }
        sentence = None
        if "economic" in test.axes and "social" in test.axes:
            sentence = quadrant_sentence(
                quadrant_name(test.axes["economic"].mean, test.axes["social"].mean),
                quadrant_name(other.axes["economic"].mean, other.axes["social"].mean),
            )
        out[key] = TestAgreement(axes, sentence)
    return out

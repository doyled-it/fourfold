"""Score one set of judgements. The rule is the one written in the data file."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field

from fourfold.scoring.data import load_data


@dataclass(frozen=True)
class Judgement:
    """One proposition's answer and how well the text supports it.

    ``answer`` may be None only when ``basis`` is ``not_addressed``.
    """

    basis: str
    answer: str | None = None


@dataclass(frozen=True)
class AxisScore:
    """Score and evidence counts for one axis.

    ``score`` is None when no stated or implied item has weight on the axis.
    ``total`` counts every item with a non-zero weight on the axis.
    """

    score: float | None
    evidence: int
    stated: int
    implied: int
    guessed: int
    total: int


@dataclass(frozen=True)
class ScoreResult:
    test: str
    axes: dict[str, AxisScore] = field(default_factory=dict)

    @property
    def scores(self) -> dict[str, float | None]:
        return {axis: a.score for axis, a in self.axes.items()}


def score_answers(test: str, answers: Mapping[int, Judgement]) -> ScoreResult:
    """Score judgements keyed by proposition id.

    Unknown test, proposition id, basis or answer raises ValueError. A
    proposition missing from ``answers`` counts as not_addressed.
    """
    data = load_data()
    if test not in data.tests:
        raise ValueError(f"unknown test {test!r}; choose from {sorted(data.tests)}")
    spec = data.tests[test]
    known = {p.id for p in spec.propositions}
    answer_weights = data.scale.weights
    basis_weights = data.scale.basis_weights
    for pid, judgement in answers.items():
        if pid not in known:
            raise ValueError(f"unknown proposition id {pid} for test {test!r}")
        if judgement.basis not in basis_weights:
            raise ValueError(f"unknown basis {judgement.basis!r} for proposition {pid}")
        if judgement.answer is None:
            if judgement.basis != "not_addressed":
                raise ValueError(
                    f"proposition {pid}: a {judgement.basis} item needs an answer"
                )
        elif judgement.answer not in answer_weights:
            raise ValueError(f"unknown answer {judgement.answer!r} for proposition {pid}")

    unanswered = Judgement("not_addressed")
    axes: dict[str, AxisScore] = {}
    for axis in spec.axes:
        numerator = 0.0
        denominator = 0.0
        counts = {"stated": 0, "implied": 0, "not_addressed": 0}
        for proposition in spec.propositions:
            axis_weight = proposition.weights[axis]
            if axis_weight == 0:
                continue
            judgement = answers.get(proposition.id, unanswered)
            counts[judgement.basis] += 1
            weight = basis_weights[judgement.basis]
            if weight and judgement.answer is not None:
                numerator += weight * axis_weight * answer_weights[judgement.answer]
                denominator += weight
        axes[axis] = AxisScore(
            score=numerator / denominator * data.formula.axis_scale
            if denominator
            else None,
            evidence=counts["stated"] + counts["implied"],
            stated=counts["stated"],
            implied=counts["implied"],
            guessed=counts["not_addressed"],
            total=sum(counts.values()),
        )
    return ScoreResult(test=test, axes=axes)

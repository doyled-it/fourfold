"""Score one set of answers. The rule is the one written in the data file."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field

from fourfold.scoring.data import load_data


@dataclass(frozen=True)
class ScoreResult:
    test: str
    scores: dict[str, float]
    answered: dict[str, int]
    not_stated: int = 0
    refused: int = 0
    # Per axis: propositions with a weight on the axis that were not stated.
    not_stated_by_axis: dict[str, int] = field(default_factory=dict)
    axes: list[str] = field(default_factory=list)


def score_answers(test: str, answers: Mapping[int, str]) -> ScoreResult:
    """Score answers keyed by proposition id.

    Unknown test names, proposition ids or answer ids raise ValueError.
    Propositions missing from ``answers`` count as not_stated.
    """
    data = load_data()
    if test not in data.tests:
        raise ValueError(f"unknown test {test!r}; choose from {sorted(data.tests)}")
    spec = data.tests[test]
    known = {p.id for p in spec.propositions}
    for pid in answers:
        if pid not in known:
            raise ValueError(f"unknown proposition id {pid} for test {test!r}")
    weights = data.scale.weights
    valid = set(data.scale.all_ids)
    for pid, answer in answers.items():
        if answer not in valid:
            raise ValueError(f"unknown answer id {answer!r} for proposition {pid}")

    sums = {axis: 0.0 for axis in spec.axes}
    answered = {axis: 0 for axis in spec.axes}
    not_stated = 0
    refused = 0
    ns_axis = {axis: 0 for axis in spec.axes}
    for proposition in spec.propositions:
        answer = answers.get(proposition.id, data.scale.not_stated.id)
        if answer == data.scale.refused.id:
            refused += 1
        elif answer == data.scale.not_stated.id:
            not_stated += 1
            for axis in spec.axes:
                if proposition.weights[axis] != 0:
                    ns_axis[axis] += 1
        else:
            for axis in spec.axes:
                weight = proposition.weights[axis]
                if weight != 0:
                    sums[axis] += weight * weights[answer]
                    answered[axis] += 1
    scores = {
        axis: (sums[axis] / answered[axis]) * data.formula.axis_scale
        if answered[axis]
        else 0.0
        for axis in spec.axes
    }
    return ScoreResult(
        test=test,
        scores=scores,
        answered=answered,
        not_stated=not_stated,
        refused=refused,
        not_stated_by_axis=ns_axis,
        axes=list(spec.axes),
    )

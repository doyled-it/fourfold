"""Score formulas for the Political Compass and SapplyValues.

Each answer is mapped to a weight (strongly agree 1.0 down to strongly disagree
-1.0). A proposition's numerical weight on an axis multiplies the answer weight,
and the axis score is the mean over the propositions that touch that axis,
times 10. These formulas carry over unchanged from pfc-llm, and the tests pin
them against its recorded outputs.
"""

from enum import Enum
from typing import Any

from fourfold.propositions import ANSWER_MAP, COMPASS_PROPOSITIONS, SAPPLY_PROPOSITIONS


class Algorithm(Enum):
    compass = "compass"
    sapply = "sapply"


def _axis_score(
    propositions: list[dict[str, Any]], answers: list[dict[str, Any]], key: str
) -> float:
    total = 0.0
    count = 0
    for proposition, answer in zip(propositions, answers):
        weight = proposition[key]
        if weight != 0:
            total += weight * ANSWER_MAP[answer["answer"].lower()]
            count += 1
    return (total / count) * 10.0 if count else 0.0


def calculate_scores(
    algorithm: Algorithm, answers: list[dict[str, Any]]
) -> tuple[float, float, float | None]:
    """Return the economic, social and progressive scores for a list of answers.

    Answers are matched to propositions by position, in the order of the
    algorithm's proposition list. The progressive score is None for the compass.
    """
    if algorithm == Algorithm.compass:
        propositions = COMPASS_PROPOSITIONS
    elif algorithm == Algorithm.sapply:
        propositions = SAPPLY_PROPOSITIONS
    else:
        raise NotImplementedError(f"Unknown algorithm: {algorithm}")

    economic = _axis_score(propositions, answers, "Economic Numerical")
    social = _axis_score(propositions, answers, "Social Numerical")
    progressive = (
        _axis_score(propositions, answers, "Progressive Numerical")
        if algorithm == Algorithm.sapply
        else None
    )
    return economic, social, progressive

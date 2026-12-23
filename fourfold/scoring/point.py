"""Whether an axis result has a point to draw."""

from __future__ import annotations

from typing import Protocol


class _HasPoint(Protocol):
    mean: float | None
    not_enough_evidence: bool


def has_point(axis: _HasPoint) -> bool:
    """True when the axis has a score and is not below its evidence floor.

    A hidden axis keeps its numbers (the tables show them in grey) but is never
    drawn as a point and never agrees or disagrees with the other method.
    """
    return axis.mean is not None and not axis.not_enough_evidence

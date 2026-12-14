"""The shared scoring data file, loaded and validated.

fourfold/data/fourfold-data.json is the single source of the propositions, the
answer scale, the formula and the confidence limits. The web scorer loads the
same file. See docs/scoring-data.md.
"""

from __future__ import annotations

import json
from functools import cache
from importlib import resources

from pydantic import BaseModel, ConfigDict, model_validator


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class ScaleAnswer(_Strict):
    id: str
    label: str
    weight: float | None


class Scale(_Strict):
    answers: list[ScaleAnswer]
    not_stated: ScaleAnswer
    refused: ScaleAnswer

    @model_validator(mode="after")
    def _check(self) -> Scale:
        if any(a.weight is None for a in self.answers):
            raise ValueError("scored answers need a weight")
        if self.not_stated.weight is not None or self.refused.weight is not None:
            raise ValueError("not_stated and refused carry no weight")
        ids = [a.id for a in self.answers] + [self.not_stated.id, self.refused.id]
        if len(set(ids)) != len(ids):
            raise ValueError("answer ids must be unique")
        return self

    @property
    def weights(self) -> dict[str, float]:
        return {a.id: a.weight for a in self.answers}  # type: ignore[misc]

    @property
    def all_ids(self) -> list[str]:
        return [*(a.id for a in self.answers), self.not_stated.id, self.refused.id]


class Formula(_Strict):
    axis_scale: float
    rule: str


class Confidence(_Strict):
    max_not_stated_share: float
    max_spread: float


class Proposition(_Strict):
    id: int
    text: str
    weights: dict[str, float]


class TestSpec(_Strict):
    __test__ = False  # not a pytest class

    name: str
    axes: list[str]
    propositions: list[Proposition]

    @model_validator(mode="after")
    def _check(self) -> TestSpec:
        if [p.id for p in self.propositions] != list(range(len(self.propositions))):
            raise ValueError("proposition ids must run 0..n-1 in list order")
        for p in self.propositions:
            if set(p.weights) != set(self.axes):
                raise ValueError(
                    f"proposition {p.id} weights must cover exactly the axes"
                )
        return self

    def axis_total(self, axis: str) -> int:
        """How many propositions carry a non-zero weight on the axis."""
        return sum(1 for p in self.propositions if p.weights[axis] != 0)


class ScoringData(_Strict):
    version: int
    scale: Scale
    formula: Formula
    confidence: Confidence
    tests: dict[str, TestSpec]


@cache
def load_data() -> ScoringData:
    text = (
        resources.files("fourfold").joinpath("data/fourfold-data.json").read_text("utf-8")
    )
    return ScoringData.model_validate(json.loads(text))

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
    weight: float


class Scale(_Strict):
    answers: list[ScaleAnswer]
    basis: list[ScaleAnswer]

    @model_validator(mode="after")
    def _check(self) -> Scale:
        for group in (self.answers, self.basis):
            ids = [a.id for a in group]
            if len(set(ids)) != len(ids):
                raise ValueError("ids must be unique within a scale")
        if [b.id for b in self.basis] != ["stated", "implied", "not_addressed"]:
            raise ValueError("basis must be stated, implied, not_addressed in that order")
        if self.basis[-1].weight != 0:
            raise ValueError("not_addressed must carry weight 0")
        return self

    @property
    def weights(self) -> dict[str, float]:
        return {a.id: a.weight for a in self.answers}

    @property
    def basis_weights(self) -> dict[str, float]:
        return {b.id: b.weight for b in self.basis}


class Formula(_Strict):
    axis_scale: float
    rule: str


class Confidence(_Strict):
    min_evidence_share: float
    min_evidence_floor: float
    max_spread: float
    range_z: float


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
        for axis in self.axes:
            if self.axis_total(axis) == 0:
                raise ValueError(f"axis {axis} has no proposition with a non-zero weight")
        return self

    def axis_total(self, axis: str) -> int:
        """How many propositions carry a non-zero weight on the axis."""
        return sum(1 for p in self.propositions if p.weights[axis] != 0)


class DirectScale(_Strict):
    min: float
    max: float
    centre: float
    divisor: float


class DirectSamples(_Strict):
    extreme: int
    random: int


class DirectSplitter(_Strict):
    min_words: int
    max_chars: int
    abbreviations: list[str]


class DirectAgreement(_Strict):
    min_gap: float


class DirectPrompt(_Strict):
    question: str
    low: str
    high: str
    topic: str


class DirectAxis(_Strict):
    prompt: str
    sign: int


class DirectSpec(_Strict):
    """Method 1, direct passage placement. See docs/scoring-data.md."""

    prompt_version: int
    batch_size: int
    scale: DirectScale
    min_scored: int
    min_scored_floor: int
    samples: DirectSamples
    splitter: DirectSplitter
    agreement: DirectAgreement
    prompts: dict[str, DirectPrompt]
    axes: dict[str, dict[str, DirectAxis]]


class ScoringData(_Strict):
    version: int
    scale: Scale
    formula: Formula
    confidence: Confidence
    tests: dict[str, TestSpec]
    direct: DirectSpec

    @model_validator(mode="after")
    def _direct_matches_tests(self) -> ScoringData:
        if set(self.direct.axes) != set(self.tests):
            raise ValueError("direct.axes must cover exactly the tests")
        for key, spec in self.tests.items():
            mapped = self.direct.axes[key]
            if set(mapped) != set(spec.axes):
                raise ValueError(f"direct.axes.{key} must cover exactly the axes")
            for axis, entry in mapped.items():
                if entry.prompt not in self.direct.prompts:
                    raise ValueError(f"direct.axes.{key}.{axis} names an unknown prompt")
                if entry.sign not in (-1, 1):
                    raise ValueError(f"direct.axes.{key}.{axis} sign must be 1 or -1")
        if self.confidence.min_evidence_floor > self.confidence.min_evidence_share:
            raise ValueError("the evidence floor must not exceed the thin-evidence flag")
        if self.direct.min_scored_floor > self.direct.min_scored:
            raise ValueError("the direct floor must not exceed the thin-evidence flag")
        scale = self.direct.scale
        if (scale.max - scale.centre) / scale.divisor != self.formula.axis_scale:
            raise ValueError(
                "direct.scale must map the passage range onto formula.axis_scale"
            )
        return self


@cache
def load_data() -> ScoringData:
    text = (
        resources.files("fourfold").joinpath("data/fourfold-data.json").read_text("utf-8")
    )
    return ScoringData.model_validate(json.loads(text))

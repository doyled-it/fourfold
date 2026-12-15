"""Read result files written by ``fourfold score``."""

from __future__ import annotations

import json
from pathlib import Path

from fourfold.scoring import DocumentResult
from fourfold.scoring.run import SCHEMA_VERSION


class PlotError(Exception):
    """A result file cannot be plotted. The message says why."""


def load_result(path: str | Path) -> DocumentResult:
    path = Path(path)
    try:
        raw = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise PlotError(f"Cannot read {path}: {exc.__class__.__name__}.") from exc
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise PlotError(f"{path} is not valid JSON ({exc.msg}).") from exc
    if not isinstance(data, dict) or "schema" not in data:
        raise PlotError(
            f'{path} is not a fourfold result file (no "schema" field). '
            "Make one with `fourfold score`."
        )
    if data["schema"] != SCHEMA_VERSION:
        hint = (
            " Re-run `fourfold score` to make a current one."
            if isinstance(data["schema"], int) and data["schema"] < SCHEMA_VERSION
            else ""
        )
        raise PlotError(
            f"{path} uses result schema {data['schema']!r}, but this version of "
            f"fourfold reads schema {SCHEMA_VERSION}.{hint}"
        )
    try:
        result = DocumentResult.from_dict(data)
    except (KeyError, TypeError, ValueError, AttributeError) as exc:
        raise PlotError(f"{path} is a malformed result file ({exc!r}).") from exc
    if not result.tests:
        raise PlotError(f"{path} has no test results to plot.")
    for key, test in result.tests.items():
        needed = ["economic", "social"] + (["progressive"] if key == "sapply" else [])
        missing = [a for a in needed if a not in test.axes]
        if missing:
            raise PlotError(
                f"{path} is a malformed result file ({key} has no "
                f"{', '.join(missing)} axis)."
            )
    return result

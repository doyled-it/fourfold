"""Build the sample result files, the README plot and the review images.

The answers come from a fake backend (no model, no network), so the results
show how the plot looks, not what any model thinks. Run from the repo root:

    uv run python scripts/build_samples.py
"""

import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tests"))

from fakes import FakeBackend  # noqa: E402

from fourfold.plot import plot_files  # noqa: E402
from fourfold.scoring import load_data, score_document  # noqa: E402

DATA = load_data()
WEIGHTS = {
    (test, p.id): p.weights
    for test, spec in DATA.tests.items()
    for p in spec.propositions
}


def responder(lean: dict[str, float], not_stated_every: int = 0, flip: float = 0.1):
    """Agree with propositions that push toward ``lean``, disagree with the rest.

    A share ``flip`` of answers go the other way, differently in each call, so
    runs differ. Unless ``not_stated_every`` is 0, most propositions are not stated.
    """

    def respond(test: str, pid: int, call: int) -> str:
        if not_stated_every and (pid * 3 + 1) % not_stated_every:
            return "not_stated"
        push = sum(lean.get(axis, 0) * w for axis, w in WEIGHTS[(test, pid)].items())
        rng = random.Random(f"{test}:{pid}:{call}")
        agree = (push >= 0) != (rng.random() < flip)
        strong = rng.random() < 0.3
        if agree:
            return "strongly_agree" if strong else "agree"
        return "strongly_disagree" if strong else "disagree"

    return respond


SAMPLES = {
    "sample-confident": ("essays-on-markets.txt", {"economic": 1, "social": -1, "progressive": 1}, 0, 0.12, 1),
    "sample-auth-left": ("state-plan.txt", {"economic": -1, "social": 1, "progressive": -1}, 0, 0.15, 2),
    "sample-low-confidence": ("short-opinion-piece.txt", {"economic": 1, "social": 1, "progressive": 1}, 4, 0.3, 3),
}  # fmt: skip


def main() -> None:
    out = ROOT / "tests" / "data"
    out.mkdir(exist_ok=True)
    for name, (source, lean, sparse, flip, seed) in SAMPLES.items():
        backend = FakeBackend(responder(lean, sparse, flip), model="sample-model")
        result = score_document("sample", backend, runs=3, seed=seed, source=source)
        (out / f"{name}.json").write_text(json.dumps(result.to_dict(), indent=1) + "\n")
        for key, t in result.tests.items():
            print(name, key, "low_confidence" if t.low_confidence else "ok",
                  {a: (round(x.mean, 2), x.spread and round(x.spread, 2)) for a, x in t.axes.items()})  # fmt: skip
    img = ROOT / "docs" / "img"
    (img / "review").mkdir(parents=True, exist_ok=True)
    plot_files([out / "sample-confident.json"], img / "sample-plot.png")
    plot_files([out / "sample-confident.json"], img / "review" / "confident.png")
    plot_files(
        [out / "sample-low-confidence.json"], img / "review" / "low-confidence.png"
    )
    plot_files(
        [out / f"{n}.json" for n in SAMPLES], img / "review" / "three-with-sapply.png"
    )
    plot_files(
        [out / "sample-auth-left.json"], img / "review" / "sapply-main.png", test="sapply"
    )


if __name__ == "__main__":
    main()

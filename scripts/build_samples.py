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

from fakes import DOC, FakeBackend  # noqa: E402

from fourfold.plot import plot_files  # noqa: E402
from fourfold.scoring import load_data, score_document  # noqa: E402

DATA = load_data()
WEIGHTS = {
    (test, p.id): p.weights
    for test, spec in DATA.tests.items()
    for p in spec.propositions
}


def responder(
    lean: dict[str, float],
    flip: float = 0.1,
    thin: frozenset[str] = frozenset(),
    mute: frozenset[str] = frozenset(),
):
    """Agree with propositions that push toward ``lean``, disagree with the rest.

    A share ``flip`` of answers go the other way, differently in each call, so
    runs differ. Propositions that weigh on a ``mute`` axis are never addressed
    (that axis has no score). Three in four of those on a ``thin`` axis are not
    addressed, which leaves little evidence.
    """

    def respond(test: str, pid: int, call: int) -> str:
        axes = {a for a, w in WEIGHTS[(test, pid)].items() if w}
        if axes & mute or (axes & thin and pid % 4):
            return "not_stated"
        push = sum(lean.get(axis, 0) * w for axis, w in WEIGHTS[(test, pid)].items())
        rng = random.Random(f"{test}:{pid}:{call}")
        agree = (push >= 0) != (rng.random() < flip)
        strong = rng.random() < 0.3
        if agree:
            return "strongly_agree" if strong else "agree"
        return "strongly_disagree" if strong else "disagree"

    return respond


ALL = frozenset({"economic", "social", "progressive"})
# name: (source, lean, seed, responder options)
SAMPLES = {
    "sample-confident": ("essays-on-markets.txt", {"economic": 1, "social": -1, "progressive": 1}, 1, {"flip": 0.12}),
    "sample-auth-left": ("state-plan.txt", {"economic": -1, "social": 1, "progressive": -1}, 2, {"flip": 0.15}),
    "sample-low-confidence": ("short-opinion-piece.txt", {"economic": 1, "social": 1, "progressive": 1}, 3, {"flip": 0.3, "thin": ALL}),
    "sample-thin": ("a-few-paragraphs.txt", {"economic": -1, "social": -1, "progressive": 1}, 4, {"flip": 0.15, "thin": frozenset({"economic", "progressive"})}),
    "sample-no-evidence": ("recipe-blog.txt", {"economic": 1, "social": 1, "progressive": -1}, 5, {"flip": 0.1, "mute": frozenset({"social", "progressive"})}),
}  # fmt: skip


def summary(name, result):
    for key, t in result.tests.items():
        axes = {
            a: (
                None if x.mean is None else round(x.mean, 2),
                f"{x.evidence_share:.0%}",
                "thin" if x.thin else "",
            )
            for a, x in t.axes.items()
        }
        print(name, key, "low" if t.low_confidence else "ok", axes)


def main() -> None:
    out = ROOT / "tests" / "data"
    out.mkdir(exist_ok=True)
    for name, (source, lean, seed, options) in SAMPLES.items():
        backend = FakeBackend(responder(lean, **options), model="sample-model")
        result = score_document(DOC, backend, runs=3, seed=seed, source=source)
        (out / f"{name}.json").write_text(json.dumps(result.to_dict(), indent=1) + "\n")
        summary(name, result)
    img = ROOT / "docs" / "img"
    (img / "review").mkdir(parents=True, exist_ok=True)
    pick = lambda *names: [out / f"{n}.json" for n in names]  # noqa: E731
    plot_files(pick("sample-confident"), img / "sample-plot.png", runs=True)
    plot_files(pick("sample-confident"), img / "sample-plot-means.png")
    review = img / "review"
    plot_files(pick("sample-confident"), review / "confident.png", runs=True)
    plot_files(pick("sample-low-confidence"), review / "low-confidence.png", runs=True)
    plot_files(
        pick("sample-confident", "sample-auth-left", "sample-low-confidence"),
        review / "three-with-sapply.png",
        runs=True,
    )
    plot_files(
        pick("sample-confident", "sample-auth-left", "sample-low-confidence"),
        review / "three-means-only.png",
    )
    plot_files(
        pick("sample-confident", "sample-thin", "sample-no-evidence"),
        review / "thin-range.png",
        runs=True,
    )
    plot_files(
        pick("sample-auth-left"), review / "sapply-main.png", test="sapply", runs=True
    )


if __name__ == "__main__":
    main()

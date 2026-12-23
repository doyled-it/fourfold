"""Build aggregate_fixture.json and prompt_fixture.json from the Python scorer.

aggregate_fixture.json holds per-run judgements and the Python TestResult.
prompt_fixture.json holds the exact prompt run.py builds for a sample batch.

The web test feeds the same judgements to the TypeScript aggregator and compares
every field with what fourfold.scoring.run._aggregate produced here. Run it from
the repository root:

    uv run python web/tests/fixtures/make_aggregate_fixture.py

The judgements are fixed by a seeded generator, and the output is committed, so
the web tests never need Python.
"""

import json
import random
from pathlib import Path

from fourfold.scoring import DocumentResult, Judgement, load_data, score_answers
from fourfold.scoring.run import _aggregate, _Run, _scale_lines, build_prompt

OUT = Path(__file__).resolve().parent / "aggregate_fixture.json"
PROMPT_OUT = Path(__file__).resolve().parent / "prompt_fixture.json"
ANSWERS = ["strongly_agree", "agree", "disagree", "strongly_disagree"]
rng = random.Random(20260101)


def quote_for(pid: int) -> str:
    return f"quoted passage for proposition {pid}"


def make_run(test, chooser, unverified=0):
    """chooser(prop) -> (basis, answer) for every proposition of the test."""
    spec = load_data().tests[test]
    judgements = {}
    quotes = {}
    for p in spec.propositions:
        basis, answer = chooser(p)
        judgements[p.id] = Judgement(basis, answer)
        if basis != "not_addressed":
            quotes[p.id] = quote_for(p.id)
    return _Run(judgements, quotes, unverified, score_answers(test, judgements))


def on_axes(p, axes):
    return any(p.weights[a] for a in axes)


def random_chooser(basis_options, axes=None, weights=None):
    def choose(p):
        if axes is not None and not on_axes(p, axes):
            return ("not_addressed", rng.choice(ANSWERS))
        basis = rng.choices(basis_options, weights=weights)[0]
        if basis == "not_addressed":
            return (basis, rng.choice(ANSWERS))
        return (basis, rng.choice(ANSWERS))

    return choose


def flip_chooser(answer):
    return lambda p: ("stated", answer)


def single_item_chooser(test, axis):
    """Exactly one stated item with weight on ``axis``; everything else a guess. A model reply always carries an answer, so guesses do too."""
    first = next(p for p in load_data().tests[test].propositions if p.weights[axis])

    def choose(p):
        if p.id == first.id:
            return ("stated", "agree")
        return ("not_addressed", "agree")

    return choose


def scenario(name, test, runs):
    result = _aggregate(load_data(), test, runs)
    doc = DocumentResult(
        source=None, model=None, runs=len(runs), seed=0, tests={test: result}
    )
    return {
        "name": name,
        "test": test,
        "runs": [
            {
                "unverified": r.unverified,
                "judgements": {
                    str(pid): {
                        "basis": j.basis,
                        "answer": j.answer,
                        "quote": r.quotes.get(pid),
                    }
                    for pid, j in r.judgements.items()
                },
            }
            for r in runs
        ],
        "expected": doc.to_dict()["tests"][test],
    }


def main() -> None:
    mixed = ["stated", "implied", "not_addressed"]
    scenarios = [
        scenario(
            "stable compass, three runs, mixed bases",
            "compass",
            [
                make_run("compass", random_chooser(mixed, weights=[5, 3, 1]), u)
                for u in (0, 2, 1)
            ],
        ),
        scenario(
            "thin economic axis in compass",
            "compass",
            [
                make_run(
                    "compass",
                    lambda p: (
                        ("stated", rng.choice(ANSWERS))
                        if p.weights["economic"] and p.id % 6 == 0
                        else ("not_addressed", rng.choice(ANSWERS))
                    ),
                )
                for _ in range(3)
            ],
        ),
        scenario(
            "null social axis, economic scored",
            "compass",
            [
                make_run(
                    "compass",
                    lambda p: (
                        (rng.choice(["stated", "implied"]), rng.choice(ANSWERS))
                        if p.weights["economic"] and not p.weights["social"]
                        else ("not_addressed", rng.choice(ANSWERS))
                    ),
                    1,
                )
                for _ in range(3)
            ],
        ),
        scenario(
            "high spread on every axis",
            "compass",
            [
                make_run("compass", flip_chooser("strongly_agree")),
                make_run("compass", flip_chooser("strongly_disagree")),
                make_run("compass", flip_chooser("agree")),
            ],
        ),
        scenario(
            "single evidence item in one run, none in another",
            "compass",
            [
                make_run("compass", single_item_chooser("compass", "economic")),
                make_run("compass", random_chooser(mixed, weights=[4, 4, 2])),
                make_run("compass", lambda p: ("not_addressed", "agree")),
            ],
        ),
        scenario(
            "sapply, two runs, implied heavy",
            "sapply",
            [
                make_run("sapply", random_chooser(mixed, weights=[1, 6, 2]), u)
                for u in (3, 0)
            ],
        ),
        scenario(
            "sapply, one run, all stated",
            "sapply",
            [make_run("sapply", random_chooser(["stated"]))],
        ),
        scenario(
            "sapply, five runs, ties in modal answer",
            "sapply",
            [
                make_run(
                    "sapply",
                    lambda p, a=a: ("stated", a),
                )
                for a in ["agree", "disagree", "agree", "disagree", "strongly_agree"]
            ],
        ),
        scenario(
            "compass, every run unscored",
            "compass",
            [make_run("compass", lambda p: ("not_addressed", "agree")) for _ in range(3)],
        ),
        scenario(
            "compass, thin economic axis just above the evidence floor",
            "compass",
            [
                make_run(
                    "compass",
                    lambda p: (
                        ("stated", rng.choice(ANSWERS))
                        if p.weights["economic"] and p.id % 3 == 0
                        else ("not_addressed", rng.choice(ANSWERS))
                    ),
                )
                for _ in range(3)
            ],
        ),
    ]
    OUT.write_text(json.dumps(scenarios, indent=1) + "\n", encoding="utf-8")
    data = load_data()
    order = ["disagree", "strongly_agree", "strongly_disagree", "agree"]
    batch = [(p.id, p.text) for p in data.tests["compass"].propositions[3:6]]
    document = "First paragraph of the document.\n\nSecond paragraph, with {braces}."
    prompt = {
        "document": document,
        "test_name": data.tests["compass"].name,
        "order": order,
        "batch": batch,
        "expected": build_prompt(
            document, data.tests["compass"].name, _scale_lines(data, order), batch
        ),
    }
    PROMPT_OUT.write_text(json.dumps(prompt, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {OUT} ({len(scenarios)} scenarios)")


if __name__ == "__main__":
    main()

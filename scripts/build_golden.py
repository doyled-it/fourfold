"""Build fourfold/data/golden.json with a reference scorer kept apart from the package.

The scorer below is written from the rule in the data file and does not import
fourfold, so a bug in one implementation cannot hide in the other. With every
basis "stated" it reduces to the pfc-llm classifier at commit 1578019 (mean of
axis weight times answer weight, times ten), and the recorded outputs check that.
Run it from the repo root:

    uv run python scripts/build_golden.py
"""

import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "fourfold" / "data" / "fourfold-data.json"
OUTPUTS = ROOT / "data" / "sapply-outputs"
GOLDEN = ROOT / "fourfold" / "data" / "golden.json"

ANSWER_MAP = {
    "strongly_agree": 1.0,
    "agree": 0.5,
    "disagree": -0.5,
    "strongly_disagree": -1.0,
}
BASIS_MAP = {"stated": 1.0, "implied": 0.5, "not_addressed": 0.0}
OLD_LABELS = {
    "strongly agree": "strongly_agree",
    "agree": "agree",
    "disagree": "disagree",
    "strongly disagree": "strongly_disagree",
}


def reference_score(propositions, axes, answers, scale=10):
    """score = scale * sum(b * w * a) / sum(b), or None when sum(b) is 0."""
    expected = {}
    for axis in axes:
        num = 0.0
        den = 0.0
        counts = {"stated": 0, "implied": 0, "not_addressed": 0}
        for proposition in propositions:
            w = proposition["weights"][axis]
            if w == 0:
                continue
            item = answers.get(
                str(proposition["id"]), {"basis": "not_addressed", "answer": None}
            )
            b = BASIS_MAP[item["basis"]]
            counts[item["basis"]] += 1
            if b > 0:
                num += b * w * ANSWER_MAP[item["answer"]]
                den += b
        expected[axis] = {
            "score": scale * num / den if den > 0 else None,
            "evidence": counts["stated"] + counts["implied"],
            "stated": counts["stated"],
            "implied": counts["implied"],
            "guessed": counts["not_addressed"],
        }
    return expected


def case(data, name, test, answers):
    spec = data["tests"][test]
    expected = reference_score(
        spec["propositions"], spec["axes"], answers, data["formula"]["axis_scale"]
    )
    return {"name": name, "test": test, "answers": answers, "expected": expected}


def item(basis, answer):
    return {"basis": basis, "answer": answer}


def main() -> None:
    data = json.loads(DATA.read_text())
    cases = []

    for path in sorted(OUTPUTS.glob("*.json")):
        recorded = json.loads(path.read_text())
        answers = {
            str(i): item("stated", OLD_LABELS[a["answer"].lower()])
            for i, a in enumerate(recorded["answers"])
        }
        built = case(data, f"recorded {path.stem}", "sapply", answers)
        # The recorded output holds the scores pfc-llm stored. They must agree.
        for axis in ("economic", "social", "progressive"):
            got = built["expected"][axis]["score"]
            assert abs(got - recorded[axis]) < 1e-9, (path.stem, axis)
        cases.append(built)

    rng = random.Random(20261214)
    scored = list(ANSWER_MAP)
    for test, spec in data["tests"].items():
        ids = [str(p["id"]) for p in spec["propositions"]]
        for answer in scored:
            cases.append(
                case(
                    data,
                    f"uniform stated {answer} {test}",
                    test,
                    {i: item("stated", answer) for i in ids},
                )
            )
        cases.append(
            case(
                data,
                f"implied only {test}",
                test,
                {i: item("implied", rng.choice(scored)) for i in ids},
            )
        )
        for n in range(3):
            answers = {}
            for i in ids:
                basis = rng.choice(["stated", "implied", "not_addressed"])
                answers[i] = item(basis, rng.choice(scored))
            cases.append(case(data, f"mixed bases {test} {n + 1}", test, answers))
        # A guessed item may carry no answer at all.
        answers = {i: item("not_addressed", None) for i in ids}
        cases.append(case(data, f"all not_addressed no answers {test}", test, answers))
        answers = {i: item("not_addressed", rng.choice(scored)) for i in ids}
        built = case(data, f"all not_addressed {test}", test, answers)
        assert all(v["score"] is None for v in built["expected"].values())
        cases.append(built)
        cases.append(case(data, f"no answers given {test}", test, {}))

        first, last = spec["axes"][0], spec["axes"][-1]
        # Evidence only on items that weigh on the first axis and not on the last.
        answers = {}
        for p in spec["propositions"]:
            basis = (
                "stated"
                if (p["weights"][first] != 0 and p["weights"][last] == 0)
                else "not_addressed"
            )
            answers[str(p["id"])] = item(basis, rng.choice(scored))
        built = case(data, f"evidence on {first} only {test}", test, answers)
        assert built["expected"][first]["score"] is not None
        assert built["expected"][last]["score"] is None
        assert built["expected"][last]["evidence"] == 0
        cases.append(built)

        # Guessed-only last axis: every item that weighs on it is a guess, the rest stated.
        answers = {}
        for p in spec["propositions"]:
            basis = "not_addressed" if p["weights"][last] != 0 else "stated"
            answers[str(p["id"])] = item(basis, rng.choice(scored))
        built = case(data, f"guessed-only {last} axis {test}", test, answers)
        assert built["expected"][last]["score"] is None
        assert built["expected"][last]["guessed"] > 0
        cases.append(built)

        # Last axis has zero answered propositions: they are missing from the answers.
        answers = {
            str(p["id"]): item("stated", rng.choice(scored))
            for p in spec["propositions"]
            if p["weights"][last] == 0
        }
        built = case(data, f"zero answered {last} axis {test}", test, answers)
        assert built["expected"][last]["score"] is None
        cases.append(built)

    GOLDEN.write_text(json.dumps(cases, indent=1) + "\n")
    print(f"wrote {len(cases)} cases to {GOLDEN}")


if __name__ == "__main__":
    main()

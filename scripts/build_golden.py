"""Build fourfold/data/golden.json with a reference scorer kept apart from the package.

The scorer below is a literal transcription of the pfc-llm classifier at commit
1578019 (the sums, the count of non-zero weights, the times-ten scaling), plus
the not_stated and refused rule. It does not import fourfold.scoring, so a bug in
one implementation cannot hide in the other. Run it from the repo root:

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
OLD_LABELS = {
    "strongly agree": "strongly_agree",
    "agree": "agree",
    "disagree": "disagree",
    "strongly disagree": "strongly_disagree",
}


def reference_score(propositions, axes, answers):
    """Old formula. Answers not in ANSWER_MAP are dropped and counted."""
    sums = {a: [] for a in axes}
    totals = {a: 0 for a in axes}
    not_stated = 0
    refused = 0
    for proposition in propositions:
        answer = answers.get(str(proposition["id"]), "not_stated")
        if answer == "refused":
            refused += 1
            continue
        if answer == "not_stated":
            not_stated += 1
            continue
        answer_score = ANSWER_MAP[answer]
        for axis in axes:
            numerical = proposition["weights"][axis]
            if numerical != 0:
                sums[axis].append(numerical * answer_score)
                totals[axis] += 1
    scores = {}
    for axis in axes:
        scores[axis] = (
            (sum(sums[axis]) / totals[axis]) * 10.0 if totals[axis] != 0 else 0.0
        )
    return scores, totals, not_stated, refused


def case(data, name, test, answers):
    spec = data["tests"][test]
    scores, totals, not_stated, refused = reference_score(
        spec["propositions"], spec["axes"], answers
    )
    return {
        "name": name,
        "test": test,
        "answers": answers,
        "expected": {
            "economic": scores["economic"],
            "social": scores["social"],
            "progressive": scores.get("progressive"),
            "answered": totals,
            "not_stated": not_stated,
            "refused": refused,
        },
    }


def main() -> None:
    data = json.loads(DATA.read_text())
    cases = []

    for path in sorted(OUTPUTS.glob("*.json")):
        recorded = json.loads(path.read_text())
        answers = {
            str(i): OLD_LABELS[a["answer"].lower()]
            for i, a in enumerate(recorded["answers"])
        }
        built = case(data, f"recorded {path.stem}", "sapply", answers)
        # The recorded output holds the scores pfc-llm stored. They must agree.
        for axis in ("economic", "social", "progressive"):
            assert abs(built["expected"][axis] - recorded[axis]) < 1e-9, (path.stem, axis)
        cases.append(built)

    for test, spec in data["tests"].items():
        ids = [str(p["id"]) for p in spec["propositions"]]
        for answer in ANSWER_MAP:
            cases.append(
                case(data, f"uniform {answer} {test}", test, dict.fromkeys(ids, answer))
            )

    rng = random.Random(20261214)
    pool = [*ANSWER_MAP, "not_stated", "refused"]
    for test, spec in data["tests"].items():
        ids = [str(p["id"]) for p in spec["propositions"]]
        for n in range(3):
            answers = {i: rng.choice(pool) for i in ids}
            cases.append(case(data, f"mixed {test} {n + 1}", test, answers))
        # Half of the propositions missing: they count as not_stated.
        partial = {i: rng.choice(list(ANSWER_MAP)) for i in ids[: len(ids) // 2]}
        cases.append(case(data, f"partial {test}", test, partial))
        # Everything not stated, and everything refused.
        cases.append(
            case(data, f"all not_stated {test}", test, dict.fromkeys(ids, "not_stated"))
        )
        cases.append(
            case(data, f"all refused {test}", test, dict.fromkeys(ids, "refused"))
        )
        # One axis left with no answered propositions: answer only the
        # propositions that carry no weight on the last axis.
        axis = spec["axes"][-1]
        answers = {
            str(p["id"]): rng.choice(list(ANSWER_MAP))
            for p in spec["propositions"]
            if p["weights"][axis] == 0
        }
        built = case(data, f"empty {axis} axis {test}", test, answers)
        assert built["expected"]["answered"][axis] == 0
        assert built["expected"][axis] == 0.0
        cases.append(built)

    GOLDEN.write_text(json.dumps(cases, indent=1) + "\n")
    print(f"wrote {len(cases)} cases to {GOLDEN}")


if __name__ == "__main__":
    main()

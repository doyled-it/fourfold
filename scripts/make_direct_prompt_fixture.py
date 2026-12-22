"""Build web/tests/fixtures/direct_prompt_fixture.json from the Python direct scorer.

The fixture holds (a) the exact prompt build_direct_prompt writes for each scale
in the data file, for a one-passage batch and a three-passage batch, and (b) two
whole score_direct runs against a scripted backend (see score_for), with the
result Python produced. The web tests check that the TypeScript buildDirectPrompt
and scoreDirect agree. Samples are left out of (b): the random picks differ by
language. Run it from
the repository root:

    uv run python scripts/make_direct_prompt_fixture.py

The output is committed, so the web tests never need Python.
"""

import json
import re
from pathlib import Path

from fourfold.scoring import load_data
from fourfold.scoring.direct import build_direct_prompt, score_direct

OUT = (
    Path(__file__).resolve().parent.parent
    / "web/tests/fixtures/direct_prompt_fixture.json"
)

BATCHES = {
    "one": [[0, "Taxes on large estates should rise."]],
    "three": [
        [4, 'He said "no" & left; $1 costs {braces} and 100% of $&.'],
        [5, "The state must guard its borders."],
        [9, "Markets allocate goods better than planners do."],
    ],
}


# The scripted backend scores passage `pid` on a scale from these two numbers.
SHIFT = {"economic": 5, "authority": 17, "cultural": 29}


def score_for(scale: str, pid: int) -> int | None:
    """The scripted score. The web test implements the same function."""
    if (pid + SHIFT[scale]) % 6 == 0:
        return None
    return (pid * 37 + SHIFT[scale]) % 101


class ScriptedBackend:
    name = "scripted"
    model = "m1"

    def __init__(self) -> None:
        self.questions = {p.question: k for k, p in load_data().direct.prompts.items()}

    def ask(self, prompt, response_model):
        scale = next(k for q, k in self.questions.items() if q in prompt)
        ids = [int(m) for m in re.findall(r"^\[(\d+)\] ", prompt, re.M)]
        return response_model.model_validate(
            {"scores": [{"id": i, "score": score_for(scale, i)} for i in ids]}
        )


def run_texts() -> list[str]:
    long = " ".join(
        f"Sentence number {n} has enough words to count as one passage."
        for n in range(1, 31)
    )
    short = "Taxes on large estates should rise. The state must guard its borders. Mr. Lee agreed with that. Nothing else mattered to him."
    return [long, short]


def main() -> None:
    spec = load_data().direct
    cases = []
    for prompt_id, prompt in spec.prompts.items():
        for name, batch in BATCHES.items():
            cases.append(
                {
                    "prompt_id": prompt_id,
                    "batch_name": name,
                    "batch": batch,
                    "expected": build_direct_prompt(prompt, [(i, t) for i, t in batch]),
                }
            )
    runs = []
    for text in run_texts():
        result = score_direct(text, ScriptedBackend(), seed=7).to_dict()
        result.pop("samples")
        runs.append({"text": text, "seed": 7, "expected": result})
    fixture = {"data_version": load_data().version, "cases": cases, "runs": runs}
    OUT.write_text(json.dumps(fixture, indent=2) + "\n")
    print(f"wrote {len(cases)} cases and {len(runs)} runs to {OUT}")


if __name__ == "__main__":
    main()

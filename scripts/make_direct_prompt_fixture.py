"""Build web/tests/fixtures/direct_prompt_fixture.json from the Python direct scorer.

The fixture holds the exact prompt build_direct_prompt writes for each scale in
the data file, for a one-passage batch and a three-passage batch. The web test
checks that the TypeScript buildDirectPrompt writes the same text. Run it from
the repository root:

    uv run python scripts/make_direct_prompt_fixture.py

The output is committed, so the web tests never need Python.
"""

import json
from pathlib import Path

from fourfold.scoring import load_data
from fourfold.scoring.direct import build_direct_prompt

OUT = Path(__file__).resolve().parent.parent / "web/tests/fixtures/direct_prompt_fixture.json"

BATCHES = {
    "one": [[0, "Taxes on large estates should rise."]],
    "three": [
        [4, 'He said "no" & left; $1 costs {braces} and 100% of $&.'],
        [5, "The state must guard its borders."],
        [9, "Markets allocate goods better than planners do."],
    ],
}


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
    OUT.write_text(json.dumps({"data_version": load_data().version, "cases": cases}, indent=2) + "\n")
    print(f"wrote {len(cases)} cases to {OUT}")


if __name__ == "__main__":
    main()

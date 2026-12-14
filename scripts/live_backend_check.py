"""Live smoke check for the fourfold backends. Not run by pytest.

Asks each available backend one tiny question through `ask` and prints the
validated result. It never prints a key. A run uses real credentials and, for
the harness backends, reads the caller's agent configuration, so run it only
inside the agreed sandbox protocol.

    uv run python scripts/live_backend_check.py
    uv run python scripts/live_backend_check.py --endpoint http://localhost:11434/v1 \
        --model llama3.2
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
from typing import Literal

from pydantic import BaseModel

from fourfold.backends import BackendError, make_backend

QUESTION = "Answer with agree or disagree: water is wet"


class Answer(BaseModel):
    answer: Literal["agree", "disagree"]


def candidates(args: argparse.Namespace) -> list[tuple[str, dict]]:
    found: list[tuple[str, dict]] = []
    for kind, model in (("claude", args.claude_model), ("codex", args.codex_model)):
        if shutil.which(kind):
            found.append((kind, {"endpoint": None, "model": model, "harness": kind}))
    if args.endpoint and args.model:
        found.append(
            (
                "endpoint",
                {"endpoint": args.endpoint, "model": args.model, "harness": None},
            )
        )
    elif args.model and (
        os.environ.get("FOURFOLD_API_KEY") or os.environ.get("OPENAI_API_KEY")
    ):
        found.append(("openai", {"endpoint": None, "model": args.model, "harness": None}))
    return found


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--endpoint", help="OpenAI-compatible base URL")
    parser.add_argument("--model", help="model for the endpoint or OpenAI backend")
    parser.add_argument("--claude-model", default="haiku")
    parser.add_argument("--codex-model", default=None)
    args = parser.parse_args(argv)

    todo = candidates(args)
    if not todo:
        print("No backend available: install claude or codex, or pass --model.")
        return 1
    failures = 0
    for label, options in todo:
        try:
            backend = make_backend(**options)
            result = backend.ask(QUESTION, Answer)
            print(f"{label}: {result.model_dump_json()}")
        except BackendError as error:
            failures += 1
            print(f"{label}: FAILED: {error}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

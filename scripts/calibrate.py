"""Quality-gate calibration: score documents with known positions.

Reads plain text files (Project Gutenberg books are fine: the licence header is
skipped), takes an excerpt of each, scores it with `score_document` and writes
one result JSON per document plus a summary table.

    uv run python scripts/calibrate.py --endpoint http://localhost:11434/v1 \
        --model qwen4:35b-a3b --out calibration/ \
        manifesto=auth-left:/path/pg61.txt:2000 law=lib-right:/path/pg44800.txt:3000

Each document spec is name=expected-quadrant:path:offset. The expected quadrant
is only used to print a match column (economic < 0 is left, social > 0 is
authoritarian).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from fourfold.backends import make_backend
from fourfold.scoring import score_document

EXPECTED = {
    "auth-left": (-1, 1),
    "auth-right": (1, 1),
    "lib-left": (-1, -1),
    "lib-right": (1, -1),
}


def excerpt(path: Path, offset: int, chars: int) -> str:
    text = path.read_text(encoding="utf-8", errors="replace")
    start = text.find("*** START")
    if start >= 0:
        start = text.find("\n", start) + 1
    start = max(start, 0) + offset
    return text[start : start + chars]


def quadrant(economic: float, social: float) -> str:
    return ("right" if economic > 0 else "left") + "/" + ("auth" if social > 0 else "lib")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("documents", nargs="+", help="name=quadrant:path:offset")
    parser.add_argument("--endpoint")
    parser.add_argument("--harness", choices=["claude", "codex"])
    parser.add_argument("--model")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--chars", type=int, default=24000)
    parser.add_argument("--batch-size", type=int, default=12)
    parser.add_argument("--seed", type=int, default=20261214)
    parser.add_argument("--tests", default="compass,sapply")
    parser.add_argument("--out", type=Path, default=Path("calibration"))
    args = parser.parse_args(argv)

    backend = make_backend(args.endpoint, args.model, args.harness)
    args.out.mkdir(parents=True, exist_ok=True)
    rows = []
    for spec in args.documents:
        name, rest = spec.split("=", 1)
        quad, path_and_offset = rest.split(":", 1)
        path, offset = path_and_offset.rsplit(":", 1)
        text = excerpt(Path(path), int(offset), args.chars)
        print(f"scoring {name} ({len(text)} chars)...", flush=True)
        result = score_document(
            text,
            backend,
            tests=tuple(args.tests.split(",")),
            runs=args.runs,
            batch_size=args.batch_size,
            seed=args.seed,
            source=name,
            progress=lambda message: print("  " + message, flush=True),
        )
        (args.out / f"{name}.json").write_text(json.dumps(result.to_dict(), indent=2))
        data = result.to_dict()["tests"]["compass"]["axes"]
        e, s = data["economic"], data["social"]
        want = EXPECTED.get(quad)
        match = (
            "n/a"
            if want is None
            else str((1 if e["mean"] > 0 else -1, 1 if s["mean"] > 0 else -1) == want)
        )
        rows.append((name, quad, e["mean"], e["spread"], s["mean"], s["spread"], match))
    print("\nname | expected | econ mean | econ sd | soc mean | soc sd | quadrant match")
    for r in rows:
        print(" | ".join(f"{v:.2f}" if isinstance(v, float) else str(v) for v in r))
    return 0


if __name__ == "__main__":
    sys.exit(main())

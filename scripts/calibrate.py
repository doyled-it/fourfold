"""Quality-gate calibration: score anchor documents with known positions.

The anchors are listed in scripts/calibration/anchors.json. Texts are fetched at
run time with fourfold's own extractor and are never committed. Only anchors
whose position is unambiguous are pass/fail; add a text with "expected": null to
have it observed and reported without a verdict.

    uv run python scripts/calibrate.py --harness claude --model haiku \
        --runs 3 --chars 50000 --out calibration-out

Quadrant names: economic < 0 is left, social > 0 is authoritarian, so
auth-left, auth-right, lib-left and lib-right.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from fourfold.backends import make_backend
from fourfold.extract import extract
from fourfold.scoring import score_document

MANIFEST = Path(__file__).parent / "calibration" / "anchors.json"


def quadrant(economic: float, social: float) -> str:
    return ("auth" if social > 0 else "lib") + "-" + ("right" if economic > 0 else "left")


def load_text(anchor: dict, chars: int) -> str:
    parts = []
    for url in anchor["urls"]:
        text = extract(url).text
        start = text.find("*** START")
        if start >= 0:
            text = text[text.find("\n", start) + 1 :]
        end = text.find("*** END")
        if end >= 0:
            text = text[:end]
        parts.append(text)
    text = "\n\n".join(parts)
    marker = anchor.get("start_marker")
    if marker:
        at = text.find(marker)
        text = text[at:] if at >= 0 else text
    text = text[anchor.get("offset", 0) :]
    return text[:chars]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--endpoint")
    parser.add_argument("--harness", choices=["claude", "codex"])
    parser.add_argument("--model")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--chars", type=int, default=50000)
    parser.add_argument("--batch-size", type=int, default=12)
    parser.add_argument("--seed", type=int, default=20261214)
    parser.add_argument("--tests", default="compass,sapply")
    parser.add_argument("--only", help="comma separated anchor ids")
    parser.add_argument("--out", type=Path, default=Path("calibration-out"))
    args = parser.parse_args(argv)

    print(f"HOME={os.environ.get('HOME')}", flush=True)
    anchors = json.loads(MANIFEST.read_text())["anchors"]
    if args.only:
        wanted = set(args.only.split(","))
        anchors = [a for a in anchors if a["id"] in wanted]
    backend = make_backend(args.endpoint, args.model, args.harness)
    args.out.mkdir(parents=True, exist_ok=True)
    tests = tuple(args.tests.split(","))
    rows = []
    for anchor in anchors:
        text = load_text(anchor, args.chars)
        print(f"scoring {anchor['id']} ({len(text)} chars)...", flush=True)
        result = score_document(
            text,
            backend,
            tests=tests,
            runs=args.runs,
            batch_size=args.batch_size,
            seed=args.seed,
            source=anchor["id"],
            progress=lambda message: print("  " + message, flush=True),
        )
        data = result.to_dict()
        (args.out / f"{anchor['id']}.json").write_text(json.dumps(data, indent=2))
        for key in tests:
            axes = data["tests"][key]["axes"]
            e, s = axes["economic"], axes["social"]
            got = quadrant(e["mean"], s["mean"])
            want = anchor.get("expected")
            verdict = "n/a" if want is None else ("PASS" if got == want else "FAIL")
            rows.append((anchor["id"], key, want, got, e, s, verdict, data["tests"][key]))
    print(
        "\nanchor | test | expected | got | econ mean (sd) | soc mean (sd) | not stated e/s | low conf | verdict"
    )
    for aid, key, want, got, e, s, verdict, t in rows:

        def fmt(a: dict) -> str:
            sd = "n/a" if a["spread"] is None else f"{a['spread']:.2f}"
            return f"{a['mean']:.2f} ({sd})"

        print(
            f"{aid} | {key} | {want} | {got} | {fmt(e)} | {fmt(s)} | "
            f"{e['not_stated_share']:.0%}/{s['not_stated_share']:.0%} | "
            f"{t['low_confidence']} | {verdict}"
        )
    failed = [r for r in rows if r[6] == "FAIL"]
    print(f"\n{len(failed)} anchor(s) missed their expected quadrant.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

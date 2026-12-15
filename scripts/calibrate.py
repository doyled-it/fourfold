"""Quality-gate calibration: score anchor documents with known positions.

The anchors are listed in scripts/calibration/anchors.json. Texts are fetched at
run time with fourfold's own extractor and are never committed. Only anchors
whose position is unambiguous are pass/fail. "expected" is a quadrant, null
(observed and reported without a verdict) or "not_enough_evidence" (a neutral
control: every axis of every test must have no mean). A url without a scheme is
read relative to the manifest folder. Each anchor's "hide" names are removed
from the text before scoring.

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


def quadrant(economic: float | None, social: float | None) -> str:
    if economic is None or social is None:
        return NOT_ENOUGH
    return ("auth" if social > 0 else "lib") + "-" + ("right" if economic > 0 else "left")


NOT_ENOUGH = "not enough evidence"


def resolve(url: str) -> str:
    """A url without a scheme is a file in the manifest folder."""
    if "://" in url:
        return url
    return str(MANIFEST.parent / url)


def load_text(anchor: dict, chars: int) -> str:
    parts = []
    for url in anchor["urls"]:
        text = extract(resolve(url)).text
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


def verdict(want: str | None, got: str, axes: dict) -> str:
    """PASS, FAIL or n/a for one test of one anchor."""
    if want is None:
        return "n/a"
    if want == "not_enough_evidence":
        return "PASS" if all(a["mean"] is None for a in axes.values()) else "FAIL"
    return "PASS" if got == want else "FAIL"


def fmt(axis: dict) -> str:
    if axis["mean"] is None:
        return "none"
    sd = "n/a" if axis["spread"] is None else f"{axis['spread']:.2f}"
    return f"{axis['mean']:.2f} ({sd})"


def fmt_range(axis: dict) -> str:
    if axis["range"] is None:
        return "none"
    return f"{axis['range'][0]:.1f}..{axis['range'][1]:.1f}"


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
            hide=anchor.get("hide", []),
            progress=lambda message: print("  " + message, flush=True),
        )
        data = result.to_dict()
        (args.out / f"{anchor['id']}.json").write_text(json.dumps(data, indent=2))
        for key in tests:
            test = data["tests"][key]
            axes = test["axes"]
            e, s = axes["economic"], axes["social"]
            got = quadrant(e["mean"], s["mean"])
            want = anchor.get("expected")
            rows.append(
                (anchor["id"], key, want, got, e, s, verdict(want, got, axes), test)
            )
    print(
        "\nanchor | test | expected | got | economic mean (sd) | social mean (sd) | "
        "evidence share e/s | range e/s | quotes unverified | verdict"
    )
    for aid, key, want, got, e, s, result, t in rows:
        print(
            f"{aid} | {key} | {want} | {got} | {fmt(e)} | {fmt(s)} | "
            f"{e['evidence_share']:.0%}/{s['evidence_share']:.0%} | "
            f"{fmt_range(e)}/{fmt_range(s)} | {t['quotes_unverified']} | {result}"
        )
    failed = [r for r in rows if r[6] == "FAIL"]
    print(f"\n{len(failed)} anchor row(s) missed their expected result.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

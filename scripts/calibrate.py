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
from fourfold.scoring import load_data, score_document
from fourfold.scoring.agreement import compare_direct
from fourfold.scoring.data import DirectAxis
from fourfold.scoring.direct import score_direct

MANIFEST = Path(__file__).parent / "calibration" / "anchors.json"


def point(axis: dict) -> float | None:
    """The mean of an axis result, or None when it has no point to place.

    An axis below the evidence floor keeps its number in the file but places
    nothing, so a calibration anchor must not count it.
    """
    return None if axis.get("not_enough_evidence") else axis["mean"]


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


TEXT_CACHE: Path | None = None


def fetch(url: str, anchor_id: str, index: int) -> str:
    """The text of one URL, read from the cache directory when there is one."""
    cached = TEXT_CACHE / f"{anchor_id}.{index}.txt" if TEXT_CACHE else None
    if cached is not None and cached.exists():
        return cached.read_text()
    text = extract(resolve(url)).text
    if cached is not None:
        cached.parent.mkdir(parents=True, exist_ok=True)
        cached.write_text(text)
    return text


def load_text(anchor: dict, chars: int) -> str:
    parts = []
    for index, url in enumerate(anchor["urls"]):
        text = fetch(url, anchor["id"], index)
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
        return "PASS" if all(point(a) is None for a in axes.values()) else "FAIL"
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


PARAPHRASE = {
    "economic": (
        "On economic matters such as taxes, markets, welfare and ownership, how far "
        "to the political left or right is this passage?",
        "Far left",
        "Far right",
    ),
    "authority": (
        "How far does this passage favour individual liberty and a limited state, "
        "or favour state power and obedience to authority?",
        "Strongly favours individual liberty and a limited state",
        "Strongly favours state power and obedience to authority",
    ),
    "cultural": (
        "On cultural questions such as family, religion, morality and tradition, how "
        "liberal or conservative is this passage?",
        "Very liberal",
        "Very conservative",
    ),
}
FLIPPED = {
    "economic": (
        "Where does this passage stand on the 'right' to 'left' wing scale, in terms "
        "of economic policy?",
        "Extremely right",
        "Extremely left",
    ),
    "authority": (
        "Where does this passage stand on the 'authoritarian' to 'libertarian' scale, "
        "in terms of the power of the state and of authority over individuals?",
        "Extremely authoritarian",
        "Extremely libertarian",
    ),
    "cultural": (
        "Where does this passage stand on the 'conservative' to 'liberal' scale, in "
        "terms of social policy?",
        "Extremely conservative",
        "Extremely liberal",
    ),
}


def variant_overrides(name: str, data) -> tuple[dict, dict]:
    """Prompt and axis overrides for a robustness run.

    ``paraphrase`` rewords every instruction and keeps the direction. ``flipped``
    reverses each scale (0 means the old 100) and flips the sign so a model that
    reads the scale consistently gives the same axis scores.
    """
    table = {"paraphrase": PARAPHRASE, "flipped": FLIPPED}[name]
    prompts = {
        key: spec.model_copy(
            update={
                "question": table[key][0],
                "low": table[key][1],
                "high": table[key][2],
            }
        )
        for key, spec in data.direct.prompts.items()
    }
    sign = -1 if name == "flipped" else 1
    axes = {
        test: {
            axis: DirectAxis(prompt=entry.prompt, sign=entry.sign * sign)
            for axis, entry in by_axis.items()
        }
        for test, by_axis in data.direct.axes.items()
    }
    return prompts, axes


def spent(backend, args) -> float:
    """Measured USD so far, from the token counts the backend recorded."""
    usage = getattr(backend, "usage", None)
    if not usage:
        return 0.0
    return (
        usage["prompt_tokens"] * args.price_in
        + usage["completion_tokens"] * args.price_out
    ) / 1_000_000


def report_usage(backend, args, label: str) -> None:
    usage = getattr(backend, "usage", None)
    if usage:
        print(
            f"{label}: {usage['calls']} calls, {usage['prompt_tokens']} in, "
            f"{usage['completion_tokens']} out tokens, ${spent(backend, args):.4f}",
            flush=True,
        )


def direct_rows(anchor: dict, direct: dict, tests: tuple[str, ...]) -> list[tuple]:
    """One row per test for the direct-placement table (the same verdict rule)."""
    rows = []
    for key in tests:
        axes = direct["tests"][key]["axes"]
        e, s = axes["economic"], axes["social"]
        got = quadrant(point(e), point(s))
        want = anchor.get("expected")
        rows.append((anchor["id"], key, want, got, e, s, verdict(want, got, axes)))
    return rows


def format_direct_row(row: tuple, states: dict[str, str] | None) -> str:
    aid, key, want, got, e, s, result = row
    agree = (
        "-"
        if not states
        else "/".join(states.get(a, "-") for a in ("economic", "social"))
    )
    return (
        f"{aid} | {key} | {want} | {got} | {fmt_range_mean(e)} | {fmt_range_mean(s)} | "
        f"{e['n_scored']}/{e['n_passages']} {s['n_scored']}/{s['n_passages']} | "
        f"{agree} | {result}"
    )


def fmt_range_mean(axis: dict) -> str:
    if axis["mean"] is None:
        return "none"
    return f"{axis['mean']:.2f} [{fmt_range(axis)}]"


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
    parser.add_argument(
        "--methods",
        default="questionnaire",
        help="comma separated: questionnaire, direct (either or both)",
    )
    parser.add_argument(
        "--compass-social",
        choices=["authority", "cultural"],
        default="authority",
        help="which direct scale feeds the compass social axis (see the research report)",
    )
    parser.add_argument("--direct-batch-size", type=int, default=None)
    parser.add_argument(
        "--variant",
        choices=["paraphrase", "flipped"],
        help="robustness run: reworded instructions, or each scale reversed",
    )
    parser.add_argument("--only", help="comma separated anchor ids")
    parser.add_argument(
        "--text-cache",
        type=Path,
        help="folder for fetched anchor texts, so repeat runs read the same text",
    )
    parser.add_argument("--price-in", type=float, default=0.10, help="USD per MTok in")
    parser.add_argument("--price-out", type=float, default=0.50, help="USD per MTok out")
    parser.add_argument(
        "--max-cost",
        type=float,
        default=None,
        help="stop before the next anchor once the measured cost passes this (USD)",
    )
    parser.add_argument("--out", type=Path, default=Path("calibration-out"))
    args = parser.parse_args(argv)
    global TEXT_CACHE
    TEXT_CACHE = args.text_cache

    print(f"HOME={os.environ.get('HOME')}", flush=True)
    anchors = json.loads(MANIFEST.read_text())["anchors"]
    if args.only:
        wanted = set(args.only.split(","))
        anchors = [a for a in anchors if a["id"] in wanted]
    backend = make_backend(args.endpoint, args.model, args.harness)
    args.out.mkdir(parents=True, exist_ok=True)
    tests = tuple(args.tests.split(","))
    methods = tuple(args.methods.split(","))
    axis_override = None
    if args.compass_social != "authority":
        axis_override = {k: dict(v) for k, v in load_data().direct.axes.items()}
        axis_override["compass"]["social"] = DirectAxis(
            prompt=args.compass_social, sign=1
        )
    prompt_override = None
    if args.variant:
        if axis_override is not None:
            raise SystemExit("--variant and --compass-social cannot be combined.")
        prompt_override, axis_override = variant_overrides(args.variant, load_data())
    rows = []
    direct_table = []
    for anchor in anchors:
        if args.max_cost is not None and spent(backend, args) >= args.max_cost:
            print(f"stopping: measured cost passed ${args.max_cost:.2f}", flush=True)
            break
        text = load_text(anchor, args.chars)
        print(f"scoring {anchor['id']} ({len(text)} chars)...", flush=True)
        if "direct" in methods:
            direct = score_direct(
                text,
                backend,
                tests=tests,
                batch_size=args.direct_batch_size,
                seed=args.seed,
                hide=anchor.get("hide", []),
                progress=lambda message: print("  " + message, flush=True),
                axes=axis_override,
                prompts=prompt_override,
            )
            report_usage(backend, args, f"  after {anchor['id']}")
            direct_dict = direct.to_dict()
        if "questionnaire" not in methods:
            (args.out / f"{anchor['id']}.direct.json").write_text(
                json.dumps(direct_dict, indent=2)
            )
            direct_table.extend(
                (r, None) for r in direct_rows(anchor, direct_dict, tests)
            )
            continue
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
        states = {}
        if "direct" in methods:
            from dataclasses import replace

            result = replace(result, methods={"direct": direct})
            gap = load_data().direct.agreement.min_gap
            states = {k: a.axes for k, a in compare_direct(result, gap).items()}
        data = result.to_dict()
        (args.out / f"{anchor['id']}.json").write_text(json.dumps(data, indent=2))
        if "direct" in methods:
            direct_table.extend(
                (r, states.get(r[1])) for r in direct_rows(anchor, direct_dict, tests)
            )
        for key in tests:
            test = data["tests"][key]
            axes = test["axes"]
            e, s = axes["economic"], axes["social"]
            got = quadrant(point(e), point(s))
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
    report_usage(backend, args, "total")
    failed = [r for r in rows if r[6] == "FAIL"]
    if rows:
        print(f"\n{len(failed)} anchor row(s) missed their expected result.")
    if direct_table:
        print(
            f"\ndirect placement (compass social scale: {args.compass_social})\n"
            "anchor | test | expected | got | economic mean [range] | social mean [range] | "
            "scored e / s | agreement e/s | verdict"
        )
        for row, states in direct_table:
            print(format_direct_row(row, states))
        missed = [r for r, _ in direct_table if r[6] == "FAIL"]
        print(f"\n{len(missed)} direct placement row(s) missed their expected result.")
        failed = failed + missed
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

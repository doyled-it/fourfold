"""Score the gallery manifest and write the example result files.

Texts come from --texts-dir (<id>.pdf, .txt or .md) first, then from the manifest
urls. Nothing is cached in the repo. The backend reads FOURFOLD_API_KEY from the
environment; no key is accepted on the command line.

    uv run python scripts/gallery/score.py --endpoint URL --model NAME \
        --texts-dir ~/scratch/texts --first-only
"""

from __future__ import annotations

import argparse
import dataclasses
import json
import os
import re
import sys
from datetime import date
from pathlib import Path

from fourfold.backends import make_backend
from fourfold.backends.base import redact
from fourfold.extract import extract
from fourfold.scoring import score_document
from fourfold.scoring.direct import score_direct

MANIFEST = Path(__file__).parent / "gallery.json"
SOURCE_MAX = 40
TEXT_SUFFIXES = (".pdf", ".txt", ".md")


def clean_title(title: str) -> str:
    return title.replace("'", "").replace('"', "").replace("\u2019", "")


def source_name(entry: dict) -> str:
    """A short display name: outlet or author surname, then the title, at most 40 chars."""
    if entry["group"] == "classic":
        label = entry["author"].split(" (")[0].split(" and ")[0].split()[-1]
    else:
        label = entry["outlet"]
    full = f"{label}: {clean_title(entry.get('short_title') or entry['title'])}"
    if len(full) <= SOURCE_MAX:
        return full
    cut = full[: SOURCE_MAX + 1]
    cut = cut[: cut.rfind(" ")] if " " in cut[1:] else cut[:SOURCE_MAX]
    return cut.rstrip(" ,.;:-\u2013")


_IMAGE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")


def strip_markup(text: str) -> str:
    """Drop markdown images and keep the text of markdown links."""
    return _LINK.sub(r"\1", _IMAGE.sub("", text))


def trim_text(text: str, entry: dict, chars: int) -> str:
    start = text.find("*** START")
    if start >= 0:
        text = text[text.find("\n", start) + 1 :]
    end = text.find("*** END")
    if end >= 0:
        text = text[:end]
    marker = entry.get("start_marker")
    if marker:
        at = text.find(marker)
        text = text[at:] if at >= 0 else text
    end_marker = entry.get("end_marker")
    if end_marker:
        at = text.find(end_marker, 1)
        text = text[:at] if at >= 0 else text
    return strip_markup(text)[:chars]


def resolve_text(entry: dict, texts_dir: Path | None, chars: int):
    """(text, source) where source is 'dir file NAME', 'url' or 'pending' (text None)."""
    if texts_dir is not None:
        for suffix in TEXT_SUFFIXES:
            path = Path(texts_dir) / f"{entry['id']}{suffix}"
            if not path.exists():
                continue
            try:
                raw = extract(str(path)).text if suffix == ".pdf" else path.read_text()
            except Exception:
                continue
            return trim_text(raw, entry, chars), f"dir file {path.name}"
    try:
        parts = [extract(url).text for url in entry["urls"]]
    except Exception:
        return None, "pending"
    return trim_text("\n\n".join(parts), entry, chars), "url"


QUOTE_MAX = 200
STRING_MAX = 240


def shorten(text: str | None, limit: int = QUOTE_MAX) -> str | None:
    """Cut at a word boundary and add '...', keeping the whole string within limit."""
    if text is None or len(text) <= limit:
        return text
    cut = text[: limit - 3]
    if " " in cut and not text[limit - 3].isspace():
        cut = cut[: cut.rfind(" ")]
    return cut.rstrip() + "..."


def trim_copyrighted(data: dict) -> dict:
    """Shorten every proposition quote and every direct sample text."""
    for test in data.get("tests", {}).values():
        for prop in test.get("propositions", []):
            prop["quote"] = shorten(prop.get("quote"))
    for method in data.get("methods", {}).values():
        method["samples"] = extreme_samples(method.get("samples", []))
        for sample in method["samples"]:
            sample["text"] = shorten(sample["text"])
    return data


KEEP_EXTREME = 2


def extreme_samples(samples: list[dict]) -> list[dict]:
    """The lowest and highest scored samples of each scale, KEEP_EXTREME of each.

    A short copyrighted piece would otherwise ship a large share of its sentences.
    """
    kept = []
    for prompt in dict.fromkeys(s["prompt"] for s in samples):
        group = sorted(
            (s for s in samples if s["prompt"] == prompt), key=lambda s: s["score"]
        )
        chosen = group[:KEEP_EXTREME] + [
            s for s in group[-KEEP_EXTREME:] if s not in group[:KEEP_EXTREME]
        ]
        kept.extend(chosen)
    return kept


def check_short_strings(value, where: str = "result") -> None:
    """Raise ValueError when any string in the result is over 240 characters."""
    if isinstance(value, str):
        if len(value) > STRING_MAX:
            raise ValueError(f"{where}: string of {len(value)} characters")
    elif isinstance(value, dict):
        for key, item in value.items():
            check_short_strings(item, f"{where}.{key}")
    elif isinstance(value, list):
        for i, item in enumerate(value):
            check_short_strings(item, f"{where}[{i}]")


def today() -> str:
    return date.today().isoformat()


def spent(backend, args) -> float:
    """Measured USD so far, from the token counts the backend recorded."""
    usage = getattr(backend, "usage", None)
    if not usage:
        return 0.0
    return (
        usage["prompt_tokens"] * args.price_in
        + usage["completion_tokens"] * args.price_out
    ) / 1_000_000


def read_json(path: Path, default):
    return json.loads(path.read_text()) if path.exists() else default


def index_row(entry: dict, result: dict, scored_on: str) -> dict:
    axes = result["tests"]["compass"]["axes"]
    row = {"id": entry["id"], "group": entry["group"]}
    if entry["group"] == "modern":
        row["topic"] = entry.get("topic")
        row["side"] = entry.get("side")
    row.update(
        {
            key: entry.get(key)
            for key in (
                "title",
                "author",
                "outlet",
                "date",
                "link",
                "license",
                "expected",
                "why",
            )
        }
    )
    row.update(
        {
            "model": result["model"].split(" / ")[-1],
            "scored_on": scored_on,
            "file": f"{entry['id']}.json",
            "quadrant": {
                key: None if axes[key].get("not_enough_evidence") else axes[key]["mean"]
                for key in ("economic", "social")
            },
        }
    )
    return row


def write_index(entries: list[dict], out: Path, rewritten: set[str]) -> None:
    """index.json from the manifest and the result files present, in manifest order."""
    old = {e["id"]: e for e in read_json(out / "index.json", {}).get("examples", [])}
    rows = []
    for entry in entries:
        path = out / f"{entry['id']}.json"
        if not path.exists():
            continue
        kept = old.get(entry["id"], {}).get("scored_on")
        scored_on = today() if entry["id"] in rewritten or not kept else kept
        rows.append(index_row(entry, json.loads(path.read_text()), scored_on))
    (out / "index.json").write_text(json.dumps({"examples": rows}, indent=2) + "\n")


def score_entry(entry: dict, text: str, backend, args) -> dict:
    hide = entry.get("hide", [])
    tests = tuple(args.tests.split(","))
    quiet = lambda message: None  # noqa: E731
    direct = score_direct(
        text, backend, tests=tests, seed=args.seed, hide=hide, progress=quiet
    )
    result = score_document(
        text,
        backend,
        tests=tests,
        runs=args.runs,
        seed=args.seed,
        source=source_name(entry),
        hide=hide,
        progress=quiet,
    )
    data = dataclasses.replace(result, methods={"direct": direct}).to_dict()
    if entry.get("license") == "copyright":
        data = trim_copyrighted(data)
        check_short_strings(data)
    return data


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--endpoint")
    parser.add_argument("--model")
    parser.add_argument("--texts-dir", type=Path)
    parser.add_argument("--only", help="comma separated entry ids")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--chars", type=int, default=50000)
    parser.add_argument("--seed", type=int, default=20261222)
    parser.add_argument("--tests", default="compass,sapply")
    parser.add_argument("--out", type=Path, default=Path("web/public/examples"))
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--first-only", action="store_true")
    parser.add_argument("--max-cost", type=float, default=8.0, help="project cap, USD")
    parser.add_argument(
        "--ledger", type=Path, default=Path("calibration-out/gallery-ledger.json")
    )
    parser.add_argument("--price-in", type=float, default=0.10, help="USD per MTok in")
    parser.add_argument("--price-out", type=float, default=0.50, help="USD per MTok out")
    args = parser.parse_args(argv)

    print(f"HOME={os.environ.get('HOME')}", flush=True)
    entries = json.loads(MANIFEST.read_text())["entries"]
    if args.only:
        wanted = set(args.only.split(","))
        entries = [e for e in entries if e["id"] in wanted]

    if args.dry_run:
        for entry in entries:
            text, source = resolve_text(entry, args.texts_dir, args.chars)
            size = "" if text is None else f" | {len(text)}"
            print(f"{entry['id']} | {source}{size}", flush=True)
        return 0

    backend = make_backend(args.endpoint, args.model, None)
    ledger = read_json(args.ledger, [])
    before = sum(row["usd"] for row in ledger)
    largest = max((row["usd"] for row in ledger), default=0.0)
    args.out.mkdir(parents=True, exist_ok=True)
    rewritten: set[str] = set()
    code = 0
    for entry in entries:
        spend = spent(backend, args)
        if before + spend >= args.max_cost or before + spend + largest > args.max_cost:
            print(
                f"stopping: ${before + spend:.4f} spent, cap ${args.max_cost:.2f}",
                flush=True,
            )
            break
        text, source = resolve_text(entry, args.texts_dir, args.chars)
        if text is None:
            print(f"{entry['id']}: text pending", flush=True)
            continue
        print(f"scoring {entry['id']} ({source}, {len(text)} chars)...", flush=True)
        try:
            data = score_entry(entry, text, backend, args)
        except Exception as exc:
            print(
                f"stopping: {entry['id']} failed: {redact(str(exc))}",
                file=sys.stderr,
                flush=True,
            )
            cost = spent(backend, args) - spend
            if cost > 0:
                ledger.append({"id": entry["id"], "usd": cost})
                args.ledger.parent.mkdir(parents=True, exist_ok=True)
                args.ledger.write_text(json.dumps(ledger, indent=2))
            code = 1
            break
        (args.out / f"{entry['id']}.json").write_text(json.dumps(data, indent=2) + "\n")
        rewritten.add(entry["id"])
        cost = spent(backend, args) - spend
        largest = max(largest, cost)
        ledger.append({"id": entry["id"], "usd": cost})
        args.ledger.parent.mkdir(parents=True, exist_ok=True)
        args.ledger.write_text(json.dumps(ledger, indent=2))
        print(f"  {entry['id']}: ${cost:.4f}", flush=True)
        if args.first_only:
            break
    write_index(
        entries if not args.only else json.loads(MANIFEST.read_text())["entries"],
        args.out,
        rewritten,
    )
    return code


if __name__ == "__main__":
    sys.exit(main())

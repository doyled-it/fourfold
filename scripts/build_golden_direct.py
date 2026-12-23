"""Build fourfold/data/golden-direct.json with reference code kept apart from the package.

The splitter, the aggregation and the agreement rule below are written from the
rules in docs/scoring-data.md and fourfold/data/fourfold-data.json, in a different
style from the package (word by word, plain arithmetic), and do not import
fourfold. A bug in one implementation cannot hide in the other. Python and the
TypeScript port both check their output against the file. Run from the repo root:

    uv run python scripts/build_golden_direct.py
"""

import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "fourfold" / "data" / "fourfold-data.json"
GOLDEN = ROOT / "fourfold" / "data" / "golden-direct.json"

WS = "[ \\t\\n\\r\\f\\v\\u00a0\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]"
END = re.compile("^(.*?)([.!?]+)([\"'\u201d\u2019)\\]]*)$", re.DOTALL)
OPEN = "\"'\u201c\u2018(["
DIGITS = "0123456789"


def starts(word):
    c = word[0]
    return c in OPEN or c in DIGITS or c.lower() != c


def reference_split(text, rules):
    abbreviations = set(rules["abbreviations"])
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    passages = []
    for block in re.split("\\n" + WS + "*\\n", text):
        words = [w for w in re.sub(WS + "+", " ", block).strip().split(" ") if w]
        sentence = []
        for k, word in enumerate(words):
            sentence.append(word)
            m = END.match(word)
            if not m or k + 1 == len(words) or not starts(words[k + 1]):
                continue
            head, run = m.group(1), m.group(2)
            if run[0] == ".":
                bare = head.lstrip("(\"'\u201c\u2018[").lower()
                if bare in abbreviations or (
                    len(bare) == 1 and bare.isalpha() and bare.isascii()
                ):
                    continue
            passages.append(sentence)
            sentence = []
        if sentence:
            passages.append(sentence)
    out = []
    for words in passages:
        if len(words) < rules["min_words"]:
            continue
        line = ""
        for word in words:
            if line and len(line) + 1 + len(word) > rules["max_chars"]:
                out.append(line)
                line = word
            else:
                line = (line + " " + word) if line else word
        out.append(line)
    return out


def reference_aggregate(scores, sign, direct, formula, confidence):
    scored = [s for s in scores if s is not None]
    n, total = len(scored), len(scores)
    share = n / total if total else 0.0
    thin = n < direct["min_scored"]
    hidden = n < direct["min_scored_floor"]
    if n == 0:
        return {"mean": None, "range": None, "passage_sd": None, "n_scored": 0,
                "n_passages": total, "evidence_share": share, "thin": thin,
                "low_confidence": True, "not_enough_evidence": True}  # fmt: skip
    scale = direct["scale"]
    avg = sum(scored) / n
    mean = sign * (avg - scale["centre"]) / scale["divisor"]
    if n == 1:
        sd, rng = None, [-formula["axis_scale"], formula["axis_scale"]]
    else:
        sd = math.sqrt(sum((s - avg) ** 2 for s in scored) / (n - 1)) / scale["divisor"]
        half = confidence["range_z"] * sd / math.sqrt(n)
        top = formula["axis_scale"]
        rng = [max(-top, mean - half), min(top, mean + half)]
    return {"mean": mean, "range": rng, "passage_sd": sd, "n_scored": n,
            "n_passages": total, "evidence_share": share, "thin": thin,
            "low_confidence": thin or hidden, "not_enough_evidence": hidden}  # fmt: skip


def reference_agreement(a, a_range, b, b_range, min_gap):
    if None in (a, b, a_range, b_range):
        return "not_compared"
    if a == 0 or b == 0:
        return "mixed"
    apart = max(a_range[0], b_range[0]) > min(a_range[1], b_range[1])
    if (a > 0) == (b > 0):
        return "mixed" if apart else "agree"
    return "disagree" if apart or abs(a - b) >= min_gap else "mixed"


SPLIT_CASES = [
    (
        "plain sentences",
        "Taxes should all fall. Spending should fall too, surely! Do we all agree? We do agree fully.",
    ),
    ("headings are dropped", "Chapter One\n\nThe state must wither away over time."),
    (
        "abbreviations and initials",
        "Mr. Smith met Dr. Jones in St. Louis. J. S. Mill disagreed with them.",
    ),
    (
        "no split before lowercase or inside numbers",
        "The rate was 3.5 percent, e.g. in 1914. then it fell again slowly.",
    ),
    (
        "closing quotes and brackets",
        'He said "we must resist." Then he left the hall (quietly). Nobody at all followed him.',
    ),
    (
        "paragraphs and whitespace",
        "The party leads the nation\nand its people today\n\nthe people follow with   joy always.",
    ),
    ("terminator runs", "Is it really so?! Yes it is so... Indeed it is true."),
    (
        "curly quotes",
        "She wrote \u201cwe will not yield.\u201d Then the council voted against her plan.",
    ),
    (
        "opening bracket and digit start a sentence",
        "The levy rose sharply last year. (It had been low before.) 1914 changed everything for them.",
    ),
    ("non-ascii capitals", "La loi est juste ici. \u00c9lan et courage pour tous."),
    (
        "windows line endings",
        "First we cut the tax rate.\r\n\r\nThen we cut the spending too.",
    ),
    (
        "initial then name",
        "He admired the work of J. K. Galbraith and of A. Smith greatly.",
    ),
    ("us abbreviation", "The U.S. Army moved north. The U.S. Navy moved south."),
    ("an unbroken run is cut at words", " ".join(["tax"] * 400)),
    ("one long word", "x" * 650 + " a b c d"),
    ("empty", "  \n\n  "),
]


def main():
    data = json.loads(DATA.read_text(encoding="utf-8"))
    direct = data["direct"]
    splitter = []
    for name, text in SPLIT_CASES:
        splitter.append(
            {
                "name": name,
                "text": text,
                "passages": reference_split(text, direct["splitter"]),
            }
        )

    agg_inputs = [
        ("many varied scores", 1, [70.0, 80.0, 90.0] * 10),
        ("sign flipped", -1, [20.0] * 25 + [None] * 25),
        ("thin", 1, [60.0] * 12 + [None] * 5),
        ("at the floor", 1, [60.0] * 8 + [None] * 40),
        ("one under the floor", 1, [60.0] * 7 + [None] * 40),
        ("none scored", 1, [None] * 8),
        ("no passages", 1, []),
        ("one passage", 1, [100.0]),
        ("one mid passage", 1, [75.0]),
        ("range clipped", 1, [100.0, 90.0]),
        ("centre", 1, [50.0] * 30),
        ("low scores", 1, [5.0, 12.0, 18.0, 9.0] * 8),
        ("progressive style", -1, [30.0, 35.0, 28.0, 40.0, 25.0] * 6),
    ]
    aggregate = []
    for name, sign, scores in agg_inputs:
        aggregate.append({
            "name": name, "sign": sign, "scores": scores,
            "expected": reference_aggregate(scores, sign, direct, data["formula"], data["confidence"]),
        })  # fmt: skip

    ag_inputs = [
        ("same side overlapping", 4.0, [2.0, 6.0], 3.0, [2.5, 3.5]),
        ("same side apart", 4.0, [3.0, 5.0], 1.0, [0.5, 1.5]),
        ("opposite apart", 2.0, [1.0, 3.0], -2.0, [-3.0, -1.0]),
        ("opposite overlapping big gap", 2.0, [-3.0, 7.0], -2.0, [-6.0, 2.5]),
        ("opposite overlapping small gap", 1.0, [-3.0, 5.0], -0.5, [-4.0, 3.0]),
        ("gap exactly at the limit", 1.5, [-5.0, 5.0], -1.5, [-5.0, 5.0]),
        ("first has no score", None, None, 3.0, [2.0, 4.0]),
        ("second has no score", 3.0, [2.0, 4.0], None, None),
        ("neither has a score", None, None, None, None),
        ("zero score", 0.0, [-1.0, 1.0], 3.0, [2.0, 4.0]),
        ("both negative overlapping", -4.0, [-6.0, -2.0], -2.5, [-3.0, -2.0]),
        ("touching ranges agree", 3.0, [1.0, 3.0], 5.0, [3.0, 7.0]),
    ]
    agreement = []
    for name, a, ar, b, br in ag_inputs:
        agreement.append({
            "name": name, "a": a, "a_range": ar, "b": b, "b_range": br,
            "min_gap": direct["agreement"]["min_gap"],
            "expected": reference_agreement(a, ar, b, br, direct["agreement"]["min_gap"]),
        })  # fmt: skip

    out = {
        "data_version": data["version"],
        "splitter": splitter,
        "aggregate": aggregate,
        "agreement": agreement,
    }
    GOLDEN.write_text(
        json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(
        f"wrote {GOLDEN.relative_to(ROOT)}: {len(splitter)} splitter, {len(aggregate)} aggregate, {len(agreement)} agreement cases"
    )


if __name__ == "__main__":
    main()

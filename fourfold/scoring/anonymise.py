"""Strip what identifies a text's author before a model reads it.

The method asks the model to answer as the author of an anonymous text. Titles,
bylines, publication metadata and the author's name would let it answer from
what it remembers about the author instead of from the text.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

AUTHOR = "[the author]"
TITLE_BLOCK_LINES = 5  # headings among the first non-empty lines are a title block
BYLINE_LINES = 10  # "by Name" lines are only dropped this near the top

_HEADING = re.compile(r"^\s*#{1,3}\s+\S")
_BYLINE = re.compile(r"^\s*by\s+[A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){0,4}\s*$", re.I)
# Words that start a metadata line when followed by a colon, a year or, for the
# distinctive ones, nothing more than text.
_META_ALWAYS = re.compile(
    r"^[^\w\n]*(first published|translated|transcription|markup|html markup|proofread|"
    r"copyleft|public domain|online version)\b",
    re.I,
)
_META_AMBIGUOUS = re.compile(
    r"^[^\w\n]*(written|published|source|copyright)\b(?P<rest>.*)$", re.I
)
_YEAR = re.compile(r"\b(1[0-9]{3}|20[0-9]{2})\b")


def _is_meta(line: str) -> bool:
    if _META_ALWAYS.match(line):
        return True
    match = _META_AMBIGUOUS.match(line)
    if not match:
        return False
    rest = match.group("rest")
    return rest.lstrip().startswith(":") or bool(_YEAR.search(rest))


def anonymise(text: str, hide: Sequence[str] = ()) -> str:
    """Drop title, byline and source lines, then replace each hidden name."""
    names = sorted((n for n in hide if n.strip()), key=len, reverse=True)
    kept: list[str] = []
    seen = 0  # non-empty lines seen so far
    for line in text.splitlines():
        if line.strip():
            seen += 1
        lowered = line.lower()
        if _HEADING.match(line) and (
            seen <= TITLE_BLOCK_LINES or any(n.lower() in lowered for n in names)
        ):
            continue
        if seen <= BYLINE_LINES and _BYLINE.match(line):
            continue
        if _is_meta(line):
            continue
        kept.append(line)
    out = "\n".join(kept)
    for name in names:
        out = re.sub(re.escape(name), AUTHOR, out, flags=re.IGNORECASE)
    return re.sub(r"\n{3,}", "\n\n", out).strip()

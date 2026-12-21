"""Split a document into passages for direct placement.

The rules are deliberately simple and are implemented the same way in
web/src/scoring/sentences.ts, so both sides cut a text at the same places. They
are pinned by the golden file (fourfold/data/golden-direct.json). Do not use a
library splitter: its rules differ between runtimes and versions.

1. Paragraphs end at a blank line. Runs of whitespace become one space.
2. In a paragraph, a sentence ends at a run of ``.``, ``!`` or ``?``, then any
   closing quotes or brackets, then a space, then a character that starts a
   sentence: a capital letter, a digit, or an opening quote or bracket.
3. A run that starts with ``.`` does not end a sentence after an abbreviation
   from the data file or a single letter (an initial).
4. A passage with fewer than ``min_words`` words is dropped (headings, fragments).
5. A passage longer than ``max_chars`` is cut at word boundaries.
"""

from __future__ import annotations

import re

from fourfold.scoring.data import DirectSplitter

# One explicit whitespace class, so Python and JavaScript agree.
_WS = "[ \\t\\n\\r\\f\\v\\u00a0\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]"
_BLANK_LINE = re.compile(f"\\n{_WS}*\\n")
_SPACES = re.compile(f"{_WS}+")
_TERMINATORS = ".!?"
_CLOSERS = "\"'\u201d\u2019)]"
_OPENERS = "\"'\u201c\u2018(["
_LEADING = "(\"'\u201c\u2018["
_DIGITS = "0123456789"


def _starts_sentence(char: str) -> bool:
    return char in _OPENERS or char in _DIGITS or char != char.lower()


def _is_abbreviation(token: str, abbreviations: set[str]) -> bool:
    token = token.lstrip(_LEADING).lower()
    if token in abbreviations:
        return True
    return len(token) == 1 and "a" <= token <= "z"


def _split_paragraph(para: str, abbreviations: set[str]) -> list[str]:
    out: list[str] = []
    n = len(para)
    start = 0
    i = 0
    while i < n:
        if para[i] not in _TERMINATORS:
            i += 1
            continue
        j = i
        while j < n and para[j] in _TERMINATORS:
            j += 1
        run_start = i
        while j < n and para[j] in _CLOSERS:
            j += 1
        boundary = j < n - 1 and para[j] == " " and _starts_sentence(para[j + 1])
        if boundary and para[run_start] == ".":
            word_start = para.rfind(" ", 0, run_start) + 1
            if _is_abbreviation(para[word_start:run_start], abbreviations):
                boundary = False
        if boundary:
            out.append(para[start:j])
            start = j + 1
            i = j + 1
        else:
            i = j
    if start < n:
        out.append(para[start:])
    return out


def _cut(passage: str, max_chars: int) -> list[str]:
    if len(passage) <= max_chars:
        return [passage]
    parts: list[str] = []
    current = ""
    for word in passage.split(" "):
        if current and len(current) + 1 + len(word) > max_chars:
            parts.append(current)
            current = word
        else:
            current = f"{current} {word}" if current else word
    if current:
        parts.append(current)
    return parts


def split_passages(text: str, rules: DirectSplitter, **_: object) -> list[str]:
    abbreviations = set(rules.abbreviations)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    passages: list[str] = []
    for raw in _BLANK_LINE.split(text):
        para = _SPACES.sub(" ", raw).strip()
        if not para:
            continue
        for sentence in _split_paragraph(para, abbreviations):
            sentence = sentence.strip()
            if len([w for w in sentence.split(" ") if w]) < rules.min_words:
                continue
            passages.extend(_cut(sentence, rules.max_chars))
    return passages

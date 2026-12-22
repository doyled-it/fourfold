// Split a document into passages for direct placement. This is the TypeScript
// twin of fourfold/scoring/sentences.py: the same rules, pinned by
// fourfold/data/golden-direct.json. Do not use Intl.Segmenter, whose rules differ
// between runtimes.
//
// 1. Paragraphs end at a blank line. Runs of whitespace become one space.
// 2. A sentence ends at a run of . ! or ?, then any closing quotes or brackets,
//    then a space, then a character that starts a sentence: a capital letter, a
//    digit, or an opening quote or bracket.
// 3. A run that starts with "." does not end a sentence after an abbreviation from
//    the data file or a single letter (an initial).
// 4. A passage with fewer than min_words words is dropped.
// 5. A passage longer than max_chars is cut at word boundaries.

export interface SplitterRules {
  min_words: number;
  max_chars: number;
  abbreviations: string[];
}

const WS = "[ \\t\\n\\r\\f\\v\\u00a0\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
const BLANK_LINE = new RegExp(`\\n${WS}*\\n`);
const SPACES = new RegExp(`${WS}+`, "g");
const TERMINATORS = ".!?";
const CLOSERS = "\"'\u201d\u2019)]";
const OPENERS = "\"'\u201c\u2018([";
const LEADING = "(\"'\u201c\u2018[";
const DIGITS = "0123456789";

function startsSentence(char: string): boolean {
  return OPENERS.includes(char) || DIGITS.includes(char) || char !== char.toLowerCase();
}

function stripLeading(token: string): string {
  let i = 0;
  while (i < token.length && LEADING.includes(token.charAt(i))) i++;
  return token.slice(i);
}

function isAbbreviation(token: string, abbreviations: Set<string>): boolean {
  const t = stripLeading(token).toLowerCase();
  if (abbreviations.has(t)) return true;
  return t.length === 1 && t >= "a" && t <= "z";
}

function splitParagraph(para: string, abbreviations: Set<string>): string[] {
  const out: string[] = [];
  const n = para.length;
  let start = 0;
  let i = 0;
  while (i < n) {
    if (!TERMINATORS.includes(para.charAt(i))) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && TERMINATORS.includes(para.charAt(j))) j++;
    const runStart = i;
    while (j < n && CLOSERS.includes(para.charAt(j))) j++;
    let boundary = j < n - 1 && para.charAt(j) === " " && startsSentence(para.charAt(j + 1));
    if (boundary && para.charAt(runStart) === ".") {
      const wordStart = para.lastIndexOf(" ", runStart - 1) + 1;
      if (isAbbreviation(para.slice(wordStart, runStart), abbreviations)) boundary = false;
    }
    if (boundary) {
      out.push(para.slice(start, j));
      start = j + 1;
      i = j + 1;
    } else {
      i = j;
    }
  }
  if (start < n) out.push(para.slice(start));
  return out;
}

function cut(passage: string, maxChars: number): string[] {
  if (passage.length <= maxChars) return [passage];
  const parts: string[] = [];
  let current = "";
  for (const word of passage.split(" ")) {
    if (current && current.length + 1 + word.length > maxChars) {
      parts.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) parts.push(current);
  return parts;
}

export function splitPassages(text: string, rules: SplitterRules): string[] {
  const abbreviations = new Set(rules.abbreviations);
  const normal = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const passages: string[] = [];
  for (const raw of normal.split(BLANK_LINE)) {
    const para = raw.replace(SPACES, " ").trim();
    if (!para) continue;
    for (const piece of splitParagraph(para, abbreviations)) {
      const sentence = piece.trim();
      if (sentence.split(" ").filter(Boolean).length < rules.min_words) continue;
      passages.push(...cut(sentence, rules.max_chars));
    }
  }
  return passages;
}

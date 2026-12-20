// The quote check: a stated or implied item must carry a verbatim quote that
// is found in the anonymised text. Port of fourfold/scoring/run.py.

// Code points of the curly quotes and dashes that become straight ones.
const SINGLE_QUOTES = [0x2018, 0x2019, 0x201a, 0x201b];
const DOUBLE_QUOTES = [0x201c, 0x201d, 0x201e, 0x201f];
const DASHES = [0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2015, 0x2212];
const QUOTE_MAP = new Map<string, string>([
  ...SINGLE_QUOTES.map((c): [string, string] => [String.fromCodePoint(c), "'"]),
  ...DOUBLE_QUOTES.map((c): [string, string] => [String.fromCodePoint(c), '"']),
  ...DASHES.map((c): [string, string] => [String.fromCodePoint(c), "-"]),
]);
const QUOTE_CHARS = new RegExp(`[${[...QUOTE_MAP.keys()].join("")}]`, "g");
const SPACE = /\s+/g;
const ELLIPSIS = /\.{3,}|…/;

export const MIN_FRAGMENT_CHARS = 12;
export const MIN_FRAGMENT_WORDS = 3;

/** Lower case, straighten quotes and dashes, collapse whitespace. */
export function normalise(text: string): string {
  const straight = text.replace(QUOTE_CHARS, (c) => QUOTE_MAP.get(c) ?? c).replaceAll("…", "...");
  return straight.replace(SPACE, " ").trim().toLowerCase();
}

function stripWrap(fragment: string): string {
  return fragment.replace(/^[ "']+|[ "']+$/g, "");
}

/**
 * True when every fragment of `quote` (split on an ellipsis) is in the text.
 * Each fragment must also be at least MIN_FRAGMENT_CHARS characters and
 * MIN_FRAGMENT_WORDS words, so a common word cannot pass as evidence.
 * `normalisedText` must already have gone through `normalise`.
 */
export function quoteInText(quote: string, normalisedText: string): boolean {
  const fragments = normalise(quote)
    .split(ELLIPSIS)
    .map(stripWrap)
    .filter((f) => f !== "");
  return (
    fragments.length > 0 &&
    fragments.every(
      (f) =>
        [...f].length >= MIN_FRAGMENT_CHARS &&
        f.split(/\s+/).filter(Boolean).length >= MIN_FRAGMENT_WORDS &&
        normalisedText.includes(f),
    )
  );
}

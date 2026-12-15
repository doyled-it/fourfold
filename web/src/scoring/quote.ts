// The quote check: a stated or implied item must carry a verbatim quote that
// is found in the anonymised text. Port of fourfold/scoring/run.py.

const QUOTE_MAP: Record<string, string> = {
  "‘": "'",
  "’": "'",
  "‚": "'",
  "‛": "'",
  "“": '"',
  "”": '"',
  "„": '"',
  "‟": '"',
  "‐": "-",
  "‑": "-",
  "‒": "-",
  "–": "-",
  "—": "-",
  "―": "-",
  "−": "-",
};
const QUOTE_CHARS = /[‘-‟‐-―−]/g;
const SPACE = /\s+/g;
const ELLIPSIS = /\.{3,}|…/;

export const MIN_FRAGMENT_CHARS = 12;
export const MIN_FRAGMENT_WORDS = 3;

/** Lower case, straighten quotes and dashes, collapse whitespace. */
export function normalise(text: string): string {
  const straight = text.replace(QUOTE_CHARS, (c) => QUOTE_MAP[c] ?? c).replaceAll("…", "...");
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

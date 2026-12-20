// Strip what identifies a text's author before a model reads it. Port of
// fourfold/scoring/anonymise.py, plus the document-marker neutraliser from
// fourfold/extract/length.py.
//
// Python's \w and \b are Unicode aware; the patterns below spell them out with
// \p{L}\p{N}_ so accented names and words behave the same way.

export const AUTHOR = "[the author]";
const TITLE_BLOCK_LINES = 5; // headings among the first non-empty lines are a title block
const BYLINE_LINES = 10; // "by Name" lines are only dropped this near the top

const W = "\\p{L}\\p{N}_";
const HEADING = new RegExp("^\\s*#{1,3}\\s+\\S", "u");
const BYLINE = new RegExp(
  `^\\s*by\\s+[A-Z][${W}.'’-]*(?:\\s+[A-Z][${W}.'’-]*){0,4}\\s*$`,
  "iu",
);
// A line is source or publication metadata only when it starts with one of
// these words and then has a colon, a four-digit year, or nothing more.
const META = new RegExp(
  `^[^${W}\\n]*(?:first published|published|written|translated|transcription|html markup|` +
    `markup|proofread|copyleft|copyright|public domain|online version|source)(?![${W}])(.*)$`,
  "iu",
);
const YEAR = new RegExp(`(?<![${W}])(?:1[0-9]{3}|20[0-9]{2})(?![${W}])`, "u");
const COLON_SOON = new RegExp(`^[\\s/&${W}]{0,24}:`, "u");
const DOCUMENT_MARKER = new RegExp(`<\\s*/?\\s*document(?![${W}])(?:\\s*>)?`, "giu");

// Python's str.splitlines boundaries.
const LINE_BREAK = new RegExp("\\r\\n|[\\n\\r\\v\\f\\x1c\\x1d\\x1e\\x85\\u2028\\u2029]");

function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split(LINE_BREAK);
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function codePoints(s: string): number {
  return [...s].length;
}

function isMeta(line: string): boolean {
  const match = META.exec(line);
  if (!match) return false;
  const rest = match[1] ?? "";
  return (
    rest.replace(/^[ \t.:;-]+|[ \t.:;-]+$/g, "") === "" || COLON_SOON.test(rest) || YEAR.test(rest)
  );
}

function escapeRegex(token: string): string {
  return token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Match a name literally, letting any whitespace (even a line break) join its words. */
function namePattern(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map(escapeRegex)
    .join("\\s+");
}

/** Drop title, byline and source lines, then replace each hidden name. */
export function anonymise(text: string, hide: readonly string[] = []): string {
  const names = hide
    .filter((n) => n.trim() !== "")
    .sort((a, b) => codePoints(b) - codePoints(a)); // stable, longest first
  const kept: string[] = [];
  let seen = 0; // non-empty lines seen so far
  for (const line of splitLines(text)) {
    if (line.trim() !== "") seen += 1;
    const lowered = line.toLowerCase();
    if (HEADING.test(line) && (seen <= TITLE_BLOCK_LINES || names.some((n) => lowered.includes(n.toLowerCase())))) {
      continue;
    }
    if (seen <= BYLINE_LINES && BYLINE.test(line)) continue;
    if (isMeta(line)) continue;
    kept.push(line);
  }
  let out = kept.join("\n");
  for (const name of names) {
    out = out.replace(new RegExp(namePattern(name), "giu"), () => AUTHOR);
  }
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

/** Remove anything that could open or close the document markers. */
export function neutralizeDocument(chunk: string): string {
  return chunk.replace(DOCUMENT_MARKER, "[removed]");
}

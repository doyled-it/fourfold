import { finishDocument } from "./text";
import type { ExtractedDocument } from "./types";

export type ParseHtml = (html: string) => Document;

/** The browser's parser. Tests pass a linkedom one instead. */
export const browserParseHtml: ParseHtml = (html) =>
  new DOMParser().parseFromString(html, "text/html");

const ELEMENT = 1;
const TEXT = 3;

const BLOCKS = new Set([
  "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DD", "DETAILS", "DIV", "DL", "DT",
  "FIELDSET", "FIGCAPTION", "FIGURE", "FORM", "H1", "H2", "H3", "H4", "H5", "H6",
  "HEADER", "HR", "MAIN", "NAV", "OL", "P", "PRE", "SECTION", "TABLE", "UL",
]);
const LINE_BREAKS = new Set(["BR", "LI", "TR"]);
const SKIPPED = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "IFRAME"]);

/** Visible text of `root`, with blank lines between block elements. */
export function blocksToText(root: Node): string {
  const out: string[] = [];
  const walk = (node: Node, inPre: boolean): void => {
    if (node.nodeType === TEXT) {
      const value = node.nodeValue ?? "";
      out.push(inPre ? value : value.replace(/\s+/g, " "));
      return;
    }
    if (node.nodeType !== ELEMENT) return;
    const tag = (node as Element).tagName.toUpperCase();
    if (SKIPPED.has(tag)) return;
    const block = BLOCKS.has(tag);
    const lineBreak = LINE_BREAKS.has(tag);
    if (block) out.push("\n\n");
    else if (lineBreak) out.push("\n");
    for (const child of Array.from(node.childNodes)) walk(child, inPre || tag === "PRE");
    if (block) out.push("\n\n");
  };
  walk(root, false);
  return out
    .join("")
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function fallbackText(html: string, parseHtml: ParseHtml): string {
  const doc = parseHtml(html);
  for (const el of Array.from(doc.querySelectorAll("script, style, nav, footer, noscript, template"))) {
    el.remove();
  }
  return blocksToText(doc.body ?? doc.documentElement);
}

/**
 * Main text of a web page. Readability picks the article and the blocks are
 * flattened to paragraphs. When Readability finds nothing, the body text is
 * used and a warning says so.
 */
export async function extractHtml(
  html: string,
  source: string | null = null,
  parseHtml: ParseHtml = browserParseHtml,
): Promise<ExtractedDocument> {
  const { Readability } = await import("@mozilla/readability");
  const article = new Readability(parseHtml(html)).parse();
  let articleText = "";
  if (article?.content) {
    const fragment = parseHtml(`<!doctype html><html><body>${article.content}</body></html>`);
    articleText = blocksToText(fragment.body ?? fragment.documentElement);
  }
  if (articleText.trim()) {
    const title = article?.title?.trim() || null;
    return finishDocument(articleText, source, "html", title);
  }
  const title = parseHtml(html).title?.trim() || null;
  return finishDocument(fallbackText(html, parseHtml), source, "html", title, [
    "No main article was found, so the text of the whole page was used. Check it for menus and other clutter before scoring.",
  ]);
}

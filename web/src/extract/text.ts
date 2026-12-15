import { ExtractError, type DocumentKind, type ExtractedDocument } from "./types";

/** Unify line endings, drop the byte order mark and NULs, trim the ends. */
export function normaliseText(raw: string): string {
  return raw
    .replace(/^﻿/, "")
    .replace(/\0/g, "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

/** Normalise `raw`, refuse an empty result, and build the document. */
export function finishDocument(
  raw: string,
  source: string | null,
  kind: DocumentKind,
  title: string | null = null,
  warnings: string[] = [],
): ExtractedDocument {
  const text = normaliseText(raw);
  if (!text) {
    const what = source ? `"${source}"` : "this document";
    throw new ExtractError(
      `No text could be extracted from ${what}: the result was empty. ` +
        "Scanned or image-only files need OCR first.",
    );
  }
  return { text, source, kind, title, warnings };
}

function markdownTitle(text: string): string | null {
  for (const line of text.split("\n")) {
    if (line.startsWith("# ")) return line.slice(2).trim() || null;
  }
  return null;
}

export function extractText(
  text: string,
  source: string | null = null,
  kind: "text" | "markdown" = "text",
): ExtractedDocument {
  const doc = finishDocument(text, source, kind);
  if (kind === "markdown") doc.title = markdownTitle(doc.text);
  return doc;
}

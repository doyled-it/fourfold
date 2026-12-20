import { extractDocx } from "./docx";
import { extractHtml, type ParseHtml } from "./html";
import { extractPdf, type PdfLoader } from "./pdf";
import { extractText } from "./text";
import { ExtractError, type ExtractedDocument } from "./types";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export interface FileDeps {
  parseHtml?: ParseHtml;
  pdfLoader?: PdfLoader;
}

type Choice = "text" | "markdown" | "html" | "pdf" | "docx";

const BY_EXTENSION: Record<string, Choice> = {
  ".txt": "text",
  ".md": "markdown",
  ".markdown": "markdown",
  ".html": "html",
  ".htm": "html",
  ".pdf": "pdf",
  ".docx": "docx",
};

const BY_MIME: Record<string, Choice> = {
  "text/plain": "text",
  "text/markdown": "markdown",
  "text/x-markdown": "markdown",
  "text/html": "html",
  "application/xhtml+xml": "html",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

const SUPPORTED = ".txt, .md, .markdown, .html, .htm, .pdf and .docx";

function choose(name: string, mime: string): Choice | null {
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot).toLowerCase() : "";
  return BY_EXTENSION[ext] ?? BY_MIME[mime.split(";")[0]?.trim().toLowerCase() ?? ""] ?? null;
}

/** Read an uploaded file, choosing the extractor by extension and then MIME type. */
export async function extractFile(file: File, deps: FileDeps = {}): Promise<ExtractedDocument> {
  if (file.size > MAX_FILE_BYTES) {
    throw new ExtractError(
      `"${file.name}" is larger than the 10 MB limit. Trim it or paste the text instead.`,
    );
  }
  const choice = choose(file.name, file.type);
  if (choice === null) {
    const old = file.name.toLowerCase().endsWith(".doc")
      ? " Old .doc files are not supported; save it as .docx first."
      : "";
    throw new ExtractError(`"${file.name}" is not a type that works here. Use ${SUPPORTED}.${old}`);
  }
  switch (choice) {
    case "text":
    case "markdown":
      return extractText(await file.text(), file.name, choice);
    case "html":
      return extractHtml(await file.text(), file.name, deps.parseHtml);
    case "pdf":
      return extractPdf(await file.arrayBuffer(), file.name, deps.pdfLoader);
    case "docx":
      return extractDocx(await file.arrayBuffer(), file.name);
  }
}

import { finishDocument } from "./text";
import { ExtractError, type ExtractedDocument } from "./types";

export const MAX_PDF_PAGES = 300;

/** The few parts of pdf.js used here, so tests can inject the legacy build or a fake. */
export interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
}
export interface PdfPageLike {
  getTextContent(): Promise<{ items: ReadonlyArray<PdfTextItem | { type: string }> }>;
  cleanup?(): void;
}
export interface PdfDocumentLike {
  numPages: number;
  getPage(n: number): Promise<PdfPageLike>;
}
export interface PdfJsLike {
  getDocument(src: Record<string, unknown>): {
    promise: Promise<PdfDocumentLike>;
    destroy(): Promise<void>;
  };
  GlobalWorkerOptions?: { workerSrc: string };
}
export type PdfLoader = () => Promise<PdfJsLike>;

/**
 * Production loader: the modern pdf.js build as its own chunk. The worker file
 * must sit next to the built chunks as `pdf.worker.min.mjs` (the build emits
 * node_modules/pdfjs-dist/build/pdf.worker.min.mjs there).
 */
export const loadPdfJs: PdfLoader = async () => {
  const pdfjs = (await import("pdfjs-dist")) as unknown as PdfJsLike;
  if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("./pdf.worker.min.mjs", import.meta.url).toString();
  }
  return pdfjs;
};

interface Line {
  y: number;
  h: number;
  endX: number;
  text: string;
}

function isTextItem(item: PdfTextItem | { type: string }): item is PdfTextItem {
  return "str" in item && Array.isArray(item.transform);
}

/** Group items into lines by baseline, then lines into paragraphs by vertical gap. */
export function pageToParagraphs(items: ReadonlyArray<PdfTextItem | { type: string }>): string[] {
  const lines: Line[] = [];
  let cur: Line | null = null;
  for (const item of items) {
    if (!isTextItem(item) || item.str === "") continue;
    const x = item.transform[4] ?? 0;
    const y = item.transform[5] ?? 0;
    const h = item.height || Math.abs(item.transform[3] ?? 0) || 10;
    if (cur && Math.abs(y - cur.y) <= 0.5 * Math.max(h, cur.h)) {
      const gap = x - cur.endX;
      const needsSpace = gap > 0.15 * h && !/\s$/.test(cur.text) && !/^\s/.test(item.str);
      cur.text += (needsSpace ? " " : "") + item.str;
      cur.endX = x + item.width;
      cur.h = Math.max(cur.h, h);
    } else {
      cur = { y, h, endX: x + item.width, text: item.str };
      lines.push(cur);
    }
  }
  const paragraphs: string[] = [];
  let current: string[] = [];
  let prev: Line | null = null;
  for (const line of lines) {
    const text = line.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (prev) {
      const drop = prev.y - line.y;
      if (drop < 0 || drop > 1.7 * Math.max(prev.h, line.h)) {
        paragraphs.push(current.join(" "));
        current = [];
      }
    }
    current.push(text);
    prev = line;
  }
  if (current.length) paragraphs.push(current.join(" "));
  return paragraphs;
}

export async function extractPdf(
  data: ArrayBuffer,
  source: string | null = null,
  loader: PdfLoader = loadPdfJs,
): Promise<ExtractedDocument> {
  const what = source ? `"${source}"` : "This PDF";
  const warnings: string[] = [];
  const pdfjs = await loader();
  // pdf.js takes ownership of the buffer it is given, so hand it a copy.
  const task = pdfjs.getDocument({
    data: new Uint8Array(data.slice(0)),
    disableFontFace: true,
    isEvalSupported: false,
    verbosity: 0,
  });
  const parts: string[] = [];
  try {
    const pdf = await task.promise;
    const last = Math.min(pdf.numPages, MAX_PDF_PAGES);
    if (pdf.numPages > MAX_PDF_PAGES) {
      warnings.push(`This PDF has ${pdf.numPages} pages. Only the first ${MAX_PDF_PAGES} were read.`);
    }
    for (let n = 1; n <= last; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      parts.push(...pageToParagraphs(content.items));
      page.cleanup?.();
    }
  } catch (err) {
    throw pdfError(err, what);
  } finally {
    await task.destroy().catch(() => {});
  }
  if (!parts.join("").trim()) {
    throw new ExtractError(
      "This PDF has no selectable text; scanned PDFs are not supported in the browser.",
    );
  }
  return finishDocument(parts.join("\n\n"), source, "pdf", null, warnings);
}

function pdfError(err: unknown, what: string): ExtractError {
  const cause = { cause: err };
  if (err instanceof ExtractError) return err;
  const name = err instanceof Error ? err.name : "";
  if (name === "PasswordException") {
    return new ExtractError("This PDF is password protected. Remove the password and try again.", cause);
  }
  if (name === "InvalidPDFException") {
    return new ExtractError(`${what} is not a valid PDF, or the file is damaged.`, cause);
  }
  return new ExtractError(`Could not read ${what}. The file may be damaged (${name || "unknown error"}).`, cause);
}

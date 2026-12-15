export type DocumentKind = "text" | "markdown" | "html" | "pdf" | "docx" | "url";

export interface ExtractedDocument {
  text: string;
  source: string | null;
  kind: DocumentKind;
  title: string | null;
  warnings: string[];
}

/** A document could not be read. The message is a plain sentence for the page. */
export class ExtractError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ExtractError";
  }
}

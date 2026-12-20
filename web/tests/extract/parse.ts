import { parseHTML } from "linkedom";

/** Test stand-in for the browser's DOMParser. */
export function parseHtml(html: string): Document {
  return parseHTML(html).document as unknown as Document;
}

import { finishDocument } from "./text";
import { ExtractError, type ExtractedDocument } from "./types";

export async function extractDocx(
  data: ArrayBuffer,
  source: string | null = null,
): Promise<ExtractedDocument> {
  const mod = await import("mammoth");
  const mammoth = (mod as { default?: typeof mod }).default ?? mod;
  let value: string;
  try {
    // Mammoth's browser build reads `arrayBuffer`, its Node build reads `buffer`.
    // Both take the same bytes, so pass both and let the build pick.
    const input = { arrayBuffer: data, buffer: data } as { arrayBuffer: ArrayBuffer };
    value = (await mammoth.extractRawText(input)).value;
  } catch (err) {
    const what = source ? `"${source}"` : "this file";
    throw new ExtractError(
      `Could not read ${what} as a Word document. The file may be damaged, password protected or an old .doc file; save it as .docx and try again.`,
      { cause: err },
    );
  }
  return finishDocument(value, source, "docx");
}

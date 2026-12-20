import { describe, expect, it } from "vitest";
import { extractDocx } from "../../src/extract/docx";
import { ExtractError } from "../../src/extract/types";
import { makeDocx } from "./make";

describe("extractDocx", () => {
  it("returns the paragraphs separated by blank lines", async () => {
    const doc = await extractDocx(await makeDocx(["First paragraph.", "Second & last."]), "essay.docx");
    expect(doc.kind).toBe("docx");
    expect(doc.source).toBe("essay.docx");
    expect(doc.text).toBe("First paragraph.\n\nSecond & last.");
    expect(doc.warnings).toEqual([]);
  });

  it("errors when the document has no text", async () => {
    await expect(extractDocx(await makeDocx([]), "empty.docx")).rejects.toThrow(/No text could be extracted/);
  });

  it("errors plainly on a file that is not a DOCX", async () => {
    const junk = new TextEncoder().encode("plain text, not a zip").buffer as ArrayBuffer;
    const err = await extractDocx(junk, "bad.docx").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect((err as Error).message).toMatch(/Could not read "bad\.docx"/);
  });
});

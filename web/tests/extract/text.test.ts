import { describe, expect, it } from "vitest";
import { extractText } from "../../src/extract/text";
import { ExtractError } from "../../src/extract/types";

describe("extractText", () => {
  it("normalises line endings, strips BOM and NULs, and trims", () => {
    const doc = extractText("﻿  first\r\nsecond\rthird\0 \n\n", "notes.txt");
    expect(doc.text).toBe("first\nsecond\nthird");
    expect(doc.kind).toBe("text");
    expect(doc.source).toBe("notes.txt");
    expect(doc.title).toBeNull();
    expect(doc.warnings).toEqual([]);
  });

  it("defaults the source to null", () => {
    expect(extractText("hello").source).toBeNull();
  });

  it("throws an ExtractError with a plain sentence when empty", () => {
    expect(() => extractText(" \r\n\0 ", "a.txt")).toThrow(ExtractError);
    expect(() => extractText("", "a.txt")).toThrow(/No text could be extracted from "a\.txt"/);
    expect(() => extractText("")).toThrow(/No text could be extracted from this document/);
  });

  it("takes the title from the first level one heading in markdown", () => {
    const doc = extractText("intro\n# The Title\n\nbody", "a.md", "markdown");
    expect(doc.kind).toBe("markdown");
    expect(doc.title).toBe("The Title");
  });
});

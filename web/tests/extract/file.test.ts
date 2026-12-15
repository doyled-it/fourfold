import { describe, expect, it } from "vitest";
import { extractFile, MAX_FILE_BYTES } from "../../src/extract/file";
import { ExtractError } from "../../src/extract/types";
import type { PdfJsLike } from "../../src/extract/pdf";
import { makeDocx, makePdf } from "./make";
import { parseHtml } from "./parse";

const legacy = () => import("pdfjs-dist/legacy/build/pdf.mjs") as unknown as Promise<PdfJsLike>;
const deps = { parseHtml, pdfLoader: legacy };

const file = (parts: BlobPart[], name: string, type = "") => new File(parts, name, { type });

describe("extractFile", () => {
  it("reads .txt as text", async () => {
    const doc = await extractFile(file(["hello\r\nworld"], "a.txt", "text/plain"), deps);
    expect(doc).toMatchObject({ kind: "text", text: "hello\nworld", source: "a.txt" });
  });

  it("reads .md and .markdown as markdown with a title", async () => {
    for (const name of ["a.md", "A.MARKDOWN"]) {
      const doc = await extractFile(file(["# Heading\n\nbody"], name), deps);
      expect(doc).toMatchObject({ kind: "markdown", title: "Heading", source: name });
    }
  });

  it("reads .html and .htm", async () => {
    const body = `<article><h1>T</h1><p>${"Some real prose that goes on. ".repeat(20)}</p></article>`;
    for (const name of ["a.html", "a.htm"]) {
      const doc = await extractFile(file([`<html><body>${body}</body></html>`], name), deps);
      expect(doc.kind).toBe("html");
      expect(doc.text).toContain("Some real prose");
    }
  });

  it("reads .pdf", async () => {
    const pdf = makePdf([[{ x: 72, y: 700, text: "Pdf body" }]]);
    const doc = await extractFile(file([pdf], "a.pdf", "application/pdf"), deps);
    expect(doc).toMatchObject({ kind: "pdf", text: "Pdf body" });
  });

  it("reads .docx", async () => {
    const docx = await makeDocx(["Word body"]);
    const doc = await extractFile(file([docx], "a.docx"), deps);
    expect(doc).toMatchObject({ kind: "docx", text: "Word body" });
  });

  it("falls back to the MIME type when the extension is missing", async () => {
    expect((await extractFile(file(["plain"], "notes", "text/plain"), deps)).kind).toBe("text");
    const pdf = makePdf([[{ x: 72, y: 700, text: "Via mime" }]]);
    expect((await extractFile(file([pdf], "download", "application/pdf"), deps)).kind).toBe("pdf");
  });

  it("refuses files over 10 MB without reading them", async () => {
    expect(MAX_FILE_BYTES).toBe(10 * 1024 * 1024);
    const big = { name: "big.txt", type: "text/plain", size: MAX_FILE_BYTES + 1 } as File;
    await expect(extractFile(big, deps)).rejects.toThrow(/larger than the 10 MB limit/);
  });

  it("lists what works when the type is unknown", async () => {
    const err = await extractFile(file(["x"], "pic.png", "image/png"), deps).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect((err as Error).message).toMatch(/\.txt, \.md, \.markdown, \.html, \.htm, \.pdf and \.docx/);
  });

  it("points old .doc files to .docx", async () => {
    await expect(extractFile(file(["x"], "old.doc"), deps)).rejects.toThrow(/save it as \.docx/i);
  });

  it("errors on an empty file", async () => {
    await expect(extractFile(file([""], "empty.txt"), deps)).rejects.toThrow(/No text could be extracted/);
  });
});

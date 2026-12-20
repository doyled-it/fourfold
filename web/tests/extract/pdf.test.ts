import { describe, expect, it } from "vitest";
import { extractPdf, MAX_PDF_PAGES, type PdfJsLike } from "../../src/extract/pdf";
import { ExtractError } from "../../src/extract/types";
import { makePdf } from "./make";

// pdf.js in node needs its legacy build, so tests inject it. Production loads the modern build.
const legacy = () => import("pdfjs-dist/legacy/build/pdf.mjs") as unknown as Promise<PdfJsLike>;

describe("extractPdf with pdf.js", () => {
  it("joins items into lines and paragraphs by vertical gap", async () => {
    const pdf = makePdf([
      [
        { x: 72, y: 720, text: "First line of one paragraph" },
        { x: 72, y: 706, text: "continues here." },
        { x: 72, y: 660, text: "A second paragraph starts." },
      ],
      [{ x: 72, y: 720, text: "Page two text." }],
    ]);
    const doc = await extractPdf(pdf, "paper.pdf", legacy);
    expect(doc.kind).toBe("pdf");
    expect(doc.source).toBe("paper.pdf");
    expect(doc.text).toBe(
      "First line of one paragraph continues here.\n\nA second paragraph starts.\n\nPage two text.",
    );
    expect(doc.warnings).toEqual([]);
  });

  it("does not detach the caller's buffer", async () => {
    const pdf = makePdf([[{ x: 72, y: 720, text: "Hello" }]]);
    await extractPdf(pdf, null, legacy);
    expect(pdf.byteLength).toBeGreaterThan(0);
  });

  it("says plainly when the PDF has no selectable text", async () => {
    const pdf = makePdf([[], []]);
    const err = await extractPdf(pdf, "scan.pdf", legacy).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect((err as Error).message).toBe(
      "This PDF has no selectable text; scanned PDFs are not supported in the browser.",
    );
  });

  it("reports a damaged file", async () => {
    const junk = new TextEncoder().encode("not a pdf at all").buffer as ArrayBuffer;
    await expect(extractPdf(junk, "x.pdf", legacy)).rejects.toThrow(/damaged|not a valid PDF/);
  });
});

// Fake pdf.js module for cases that are awkward to build as real files.
function fakePdfJs(opts: {
  pages?: number;
  reject?: { name: string; message?: string };
  textOf?: (page: number) => string;
}): PdfJsLike {
  const numPages = opts.pages ?? 1;
  return {
    getDocument: () => ({
      promise: opts.reject
        ? Promise.reject(Object.assign(new Error(opts.reject.message ?? "x"), { name: opts.reject.name }))
        : Promise.resolve({
            numPages,
            getPage: async (n: number) => ({
              getTextContent: async () => ({
                items: [
                  {
                    str: (opts.textOf ?? ((p) => `text of page ${p}`))(n),
                    transform: [12, 0, 0, 12, 72, 700],
                    width: 100,
                    height: 12,
                    hasEOL: false,
                  },
                ],
              }),
              cleanup: () => {},
            }),
          }),
      destroy: async () => {},
    }),
  };
}

describe("extractPdf with a fake pdf.js", () => {
  const buf = new ArrayBuffer(8);

  it("gives a clear error for password protected PDFs", async () => {
    const lib = fakePdfJs({ reject: { name: "PasswordException" } });
    await expect(extractPdf(buf, "locked.pdf", async () => lib)).rejects.toThrow(
      "This PDF is password protected. Remove the password and try again.",
    );
  });

  it("caps at 300 pages with a warning", async () => {
    const lib = fakePdfJs({ pages: 301 });
    const doc = await extractPdf(buf, null, async () => lib);
    expect(MAX_PDF_PAGES).toBe(300);
    expect(doc.text.split("\n\n")).toHaveLength(300);
    expect(doc.text).toContain("text of page 300");
    expect(doc.text).not.toContain("text of page 301");
    expect(doc.warnings).toEqual(["This PDF has 301 pages. Only the first 300 were read."]);
  });

  it("wraps other pdf.js failures", async () => {
    const lib = fakePdfJs({ reject: { name: "UnknownErrorException", message: "boom" } });
    await expect(extractPdf(buf, "x.pdf", async () => lib)).rejects.toThrow(ExtractError);
  });
});

import { describe, expect, it } from "vitest";
import { extractHtml, fallbackText } from "../../src/extract/html";
import { ExtractError } from "../../src/extract/types";
import { parseHtml } from "./parse";

const para = (n: number) =>
  `Paragraph ${n} says that markets and families matter, and it goes on for long enough to look like real prose. `.repeat(
    3,
  );

const PAGE = `<!doctype html><html><head><title>Site | The Real Title</title></head><body>
<nav><a href="/">Home</a><a href="/about">About</a></nav>
<article><h1>The Real Title</h1>
<p>${para(1)}</p>
<p>${para(2)}</p>
<ul><li>First point</li><li>Second point</li></ul>
<p>${para(3)}<br>after a break</p>
</article>
<footer>Copyright nobody</footer>
<script>var tracking = 1;</script>
</body></html>`;

describe("extractHtml", () => {
  it("returns the article with blank-line paragraph breaks and no chrome", async () => {
    const doc = await extractHtml(PAGE, "https://example.com/post", parseHtml);
    expect(doc.kind).toBe("html");
    expect(doc.source).toBe("https://example.com/post");
    expect(doc.title).toMatch(/The Real Title/);
    const paragraphs = doc.text.split("\n\n");
    expect(paragraphs.length).toBeGreaterThanOrEqual(4);
    expect(paragraphs.some((p) => p.startsWith("Paragraph 1 says"))).toBe(true);
    expect(paragraphs.some((p) => p.startsWith("Paragraph 2 says"))).toBe(true);
    expect(doc.text).toContain("First point\nSecond point");
    expect(doc.text).toContain("after a break");
    expect(doc.text).not.toContain("Copyright nobody");
    expect(doc.text).not.toContain("tracking");
    expect(doc.text).not.toContain("Home");
    expect(doc.warnings).toEqual([]);
  });

  it("falls back to body text with a warning when Readability finds nothing", async () => {
    const html =
      "<html><body><aside>Short note that matters.</aside></body></html>";
    const doc = await extractHtml(html, null, parseHtml);
    expect(doc.text).toBe("Short note that matters.");
    expect(doc.warnings).toHaveLength(1);
    expect(doc.warnings[0]).toMatch(/whole page/);
  });

  it("fallback text drops script, style, nav and footer", () => {
    const html =
      "<html><body><nav>Menu</nav><p>Keep this.</p><p>And this.</p><style>p{}</style>" +
      "<script>x()</script><footer>Foot</footer></body></html>";
    expect(fallbackText(html, parseHtml)).toBe("Keep this.\n\nAnd this.");
  });

  it("throws when the page has no text at all", async () => {
    await expect(
      extractHtml("<html><body><script>x()</script></body></html>", "page.html", parseHtml),
    ).rejects.toThrow(ExtractError);
  });

  it("does not run script content or leak style rules into the text", async () => {
    const html = `<html><body><style>p{color:red}</style><article><p>${para(1)}</p><p>${para(2)}</p></article></body></html>`;
    const doc = await extractHtml(html, null, parseHtml);
    expect(doc.text).not.toContain("color:red");
  });
});

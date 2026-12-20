import { describe, expect, it } from "vitest";
import { normalise, quoteInText } from "../src/scoring/quote";

const DOC = "The author believes in free markets and strong families.";

describe("quote check", () => {
  it("normalises quotes, dashes, ellipses and whitespace", () => {
    const text =
      "It's the “free  market  system” – and   more good things.\nNext line follows here";
    const n = normalise(text);
    expect(quoteInText('it’s THE "free market system" - and more good', n)).toBe(true);
    expect(quoteInText("free market system ... next line follows", n)).toBe(true);
    expect(quoteInText("free market system … next line follows", n)).toBe(true);
    expect(quoteInText("free market system ... never said here", n)).toBe(false);
    expect(quoteInText("", n)).toBe(false);
    expect(quoteInText("...", n)).toBe(false);
  });

  it("normalise lower-cases and trims", () => {
    expect(normalise("  Hello ‘World’… \n")).toBe("hello 'world'...");
  });

  it("demotes short quotes even when present in the text", () => {
    const n = normalise(DOC);
    expect(quoteInText("believes in free markets", n)).toBe(true);
    expect(quoteInText("free markets", n)).toBe(false); // 12 chars, 2 words
    expect(quoteInText("author believes", n)).toBe(false); // 2 words
    expect(quoteInText("the a b c d e f", n)).toBe(false); // under 12 chars
    expect(quoteInText("free markets ... and strong families", n)).toBe(false); // fragment 1 short
    expect(quoteInText("believes in free markets ... and strong families", n)).toBe(true);
  });

  it("strips wrapping quote marks from fragments", () => {
    const n = normalise(DOC);
    expect(quoteInText('"believes in free markets"', n)).toBe(true);
  });
});

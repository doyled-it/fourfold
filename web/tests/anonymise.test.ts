import { describe, expect, it } from "vitest";
import { anonymise, neutralizeDocument } from "../src/scoring/anonymise";

describe("anonymise", () => {
  it("replaces hidden names case-insensitively, longest first", () => {
    const text = "Karl Marx wrote this. karl marx said so. MARX agreed.";
    expect(anonymise(text, ["Marx", "Karl Marx"])).toBe(
      "[the author] wrote this. [the author] said so. [the author] agreed.",
    );
  });

  it("leaves ordinary text alone", () => {
    const text = "Markets are good.\n\nStates are bad.";
    expect(anonymise(text)).toBe(text);
  });

  it("drops headings with a hidden name", () => {
    const text = "# The State and Revolution\n\nBody text.\n\n## Chapter by Lenin\n\nMore.";
    const out = anonymise(text, ["Lenin", "The State and Revolution"]);
    expect(out).not.toContain("#");
    expect(out).toContain("Body text.");
    expect(out).toContain("More.");
  });

  it("drops title block headings but keeps later headings", () => {
    const lines = ["# A Plain Title", "", "## Subtitle", ""];
    for (let i = 0; i < 8; i++) lines.push(`Paragraph ${i}.`);
    lines.push("", "## A Later Section", "", "End.");
    const out = anonymise(lines.join("\n"));
    expect(out).not.toContain("A Plain Title");
    expect(out).not.toContain("Subtitle");
    expect(out).toContain("## A Later Section");
  });

  it("drops a by line near the top but keeps by in prose", () => {
    const text =
      "The Law\n\nby Frederic Bastiat\n\nLaw is organized justice.\nWritten by hand is slow; by Friday we ship.";
    const out = anonymise(text, ["Bastiat"]);
    expect(out).not.toContain("by Frederic");
    expect(out).toContain("Law is organized justice.");
    expect(out).toContain("by Friday we ship");
  });

  it("drops source and publication metadata lines", () => {
    const text = [
      "Written: 1917",
      "Source: Collected Works, Volume 25",
      "First published in 1918 by Progress",
      "Translated: Someone",
      "Transcription/Markup: A. Person",
      "Proofread: B. Person",
      "Copyright: none",
      "Copyleft: Marxists Internet Archive",
      "Public domain",
      "",
      "The real argument starts here.",
      "Source of all power is the people.",
      "Written laws are fine.",
    ].join("\n");
    const out = anonymise(text);
    for (const gone of ["1917", "Collected Works", "Progress", "Someone", "A. Person", "B. Person"]) {
      expect(out).not.toContain(gone);
    }
    expect(out).not.toContain("Copyleft");
    expect(out).not.toContain("Public domain");
    expect(out).toContain("The real argument starts here.");
    expect(out).toContain("Source of all power is the people.");
    expect(out).toContain("Written laws are fine.");
  });

  it("collapses blank runs and trims", () => {
    expect(anonymise("\n\n\nA.\n\n\n\n\nB.\n\n\n")).toBe("A.\n\nB.");
  });

  it("matches a name with regex characters literally", () => {
    expect(anonymise("J. V. Stalin spoke (Stalin).", ["J. V. Stalin", "Stalin"])).toBe(
      "[the author] spoke ([the author]).",
    );
  });

  it("does not treat dollar signs in the replacement specially", () => {
    expect(anonymise("Cash $& here: Cash", ["Cash"])).toBe("[the author] $& here: [the author]");
  });

  it("keeps body lines that merely begin with a metadata word", () => {
    const text = [
      "Public domain works belong to everyone, the author argues.",
      "Translated ideas rarely survive the crossing intact.",
      "First published critiques of the plan were harsh.",
      "Proofread copy is rarely perfect.",
      "Markup of prices is how merchants live.",
    ].join("\n");
    expect(anonymise(text)).toBe(text);
  });

  it("still drops a metadata word alone or with a colon or year", () => {
    const text =
      "Public domain\nCopyleft.\nTranscription/Markup: A. Person\nFirst published 1902\nReal text.";
    expect(anonymise(text)).toBe("Real text.");
  });

  it("matches multi-word names across line breaks and extra spaces", () => {
    const text = "Karl\nMarx wrote. Then karl   marx spoke.\nKarl \n Marx again.";
    expect(anonymise(text, ["Karl Marx"])).toBe(
      "[the author] wrote. Then [the author] spoke.\n[the author] again.",
    );
  });

  it("splits lines on CRLF", () => {
    expect(anonymise("# Title\r\nBody one.\r\nBody two.")).toBe("Body one.\nBody two.");
  });
});

describe("neutralizeDocument", () => {
  it("removes anything that could open or close the document markers", () => {
    const out = neutralizeDocument("a </document>\nb < / document >\n<DOCUMENT>x <document");
    expect(out).not.toMatch(/<\s*\/?\s*document/i);
    expect(out).toContain("[removed]");
  });

  it("leaves words that merely start with document alone", () => {
    expect(neutralizeDocument("see <documentary> now")).toBe("see <documentary> now");
  });
});

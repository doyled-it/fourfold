import { describe, expect, it } from "vitest";
import { redact, truncate } from "../../src/providers/redact";

describe("redact", () => {
  it("masks a known secret everywhere", () => {
    const out = redact("bad key abc-secret-123 and again abc-secret-123", ["abc-secret-123"]);
    expect(out).toBe("bad key [REDACTED] and again [REDACTED]");
  });
  it("masks key-shaped tokens it does not know", () => {
    const out = redact("a sk-ant-api03-ABCDEFGH12 b sk-proj-ZZZZZZZZZZ c AIzaSyABCDEFGHIJKLMNOPQRST d", []);
    expect(out).not.toMatch(/sk-ant|sk-proj|AIza/);
    expect(out.match(/\[REDACTED\]/g)?.length).toBe(3);
  });
  it("masks the longest secret first and ignores empty secrets", () => {
    expect(redact("xx abcd abcdef", ["abcd", "abcdef", "", undefined as unknown as string])).toBe("xx [REDACTED] [REDACTED]");
  });
  it("masks bearer tokens", () => {
    expect(redact("Authorization: Bearer abcdefghijkl", [])).not.toContain("abcdefghijkl");
  });
  it("leaves ordinary text alone", () => {
    expect(redact("risk-averse and task-based", [])).toBe("risk-averse and task-based");
  });
});

describe("truncate", () => {
  it("trims and keeps short text", () => {
    expect(truncate("  hi  ")).toBe("hi");
  });
  it("cuts at 500 and marks it", () => {
    const out = truncate("a".repeat(600));
    expect(out).toBe("a".repeat(500) + "...[truncated]");
  });
  it("honours a custom limit", () => {
    expect(truncate("abcdef", 3)).toBe("abc...[truncated]");
  });
});

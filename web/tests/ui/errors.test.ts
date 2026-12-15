import { describe, expect, it } from "vitest";
import { ProviderError } from "../../src/providers/errors";
import { ReplyError } from "../../src/scoring/run";
import { describeFailure } from "../../src/ui/errors";
import { KEY } from "./fixtures";

describe("describeFailure", () => {
  it("has a plain message per provider error kind", () => {
    const kinds = ["invalid_key", "rate_limited", "network", "server", "reply_invalid", "bad_request"] as const;
    const titles = new Set<string>();
    for (const kind of kinds) {
      const f = describeFailure(new ProviderError(kind, "x"), [KEY], "anthropic", false);
      expect(f.title.length).toBeGreaterThan(3);
      expect(f.advice.length).toBeGreaterThan(10);
      titles.add(f.title);
    }
    expect(titles.size).toBe(kinds.length);
  });
  it("mentions CORS for network errors", () => {
    const f = describeFailure(new ProviderError("network", "x"), [], "anthropic", false);
    expect(f.advice).toMatch(/CORS/);
  });
  it("offers relay for an OpenAI network error when relay is off", () => {
    expect(describeFailure(new ProviderError("network", "x"), [], "openai", false).suggestRelay).toBe(true);
    expect(describeFailure(new ProviderError("network", "x"), [], "openai", true).suggestRelay).toBe(false);
    expect(describeFailure(new ProviderError("network", "x"), [], "gemini", false).suggestRelay).toBe(false);
  });
  it("treats an abort as a cancel", () => {
    expect(describeFailure(new ProviderError("aborted", "x"), [], "openai", false).cancelled).toBe(true);
    expect(describeFailure(new DOMException("a", "AbortError"), [], "openai", false).cancelled).toBe(true);
  });
  it("treats a ReplyError as an invalid reply", () => {
    expect(describeFailure(new ReplyError("bad"), [], "openai", false).title).toMatch(/reply/i);
  });
  it("never includes the key, even from a provider message", () => {
    const f = describeFailure(new ProviderError("server", `boom ${KEY} Bearer abcdefghijkl`), [KEY], "anthropic", false);
    expect(JSON.stringify(f)).not.toContain(KEY);
    expect(JSON.stringify(f)).not.toContain("abcdefghijkl");
  });
  it("redacts an unknown error's message", () => {
    const f = describeFailure(new Error(`oops ${KEY}`), [KEY], "anthropic", false);
    expect(JSON.stringify(f)).not.toContain(KEY);
  });
});

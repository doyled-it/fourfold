import { describe, expect, it } from "vitest";
import {
  charLimitFor,
  checkLength,
  estimateCalls,
  estimateInputTokens,
  DEFAULT_CHAR_LIMIT,
  MODEL_LIMITS,
} from "../../src/extract/limits";

describe("charLimitFor", () => {
  it("matches the CLI table (window x 0.6 x 3.5)", () => {
    expect(MODEL_LIMITS).toEqual({
      "gpt-4o": 268_800,
      "gpt-4.1": 2_100_000,
      claude: 420_000,
      llama3: 16_800,
      qwen: 67_200,
      gemma: 16_800,
    });
  });

  it("uses the model prefix", () => {
    expect(charLimitFor("gpt-4o-mini")).toBe(268_800);
    expect(charLimitFor("claude-sonnet-5-5")).toBe(420_000);
    expect(charLimitFor("llama3.1:8b")).toBe(16_800);
  });

  it("lets the longest prefix win", () => {
    // "gpt-4.1" must not be read as a shorter prefix of anything else.
    expect(charLimitFor("gpt-4.1-mini")).toBe(2_100_000);
  });

  it("ignores a vendor prefix such as openai/ and letter case", () => {
    expect(charLimitFor("openai/gpt-4o")).toBe(268_800);
    expect(charLimitFor("Anthropic/Claude-3")).toBe(420_000);
  });

  it("falls back to 200,000 for unknown or missing names", () => {
    expect(DEFAULT_CHAR_LIMIT).toBe(200_000);
    expect(charLimitFor(null)).toBe(200_000);
    expect(charLimitFor("")).toBe(200_000);
    expect(charLimitFor("mystery-model")).toBe(200_000);
  });
});

describe("checkLength", () => {
  it("accepts text at the limit and refuses text over it", () => {
    expect(checkLength("abcde", 5)).toEqual({ ok: true, chars: 5, limit: 5 });
    expect(checkLength("abcdef", 5)).toEqual({ ok: false, chars: 6, limit: 5 });
  });

  it("counts characters, not UTF-16 units", () => {
    expect(checkLength("a\u{1F600}b", 3)).toEqual({ ok: true, chars: 3, limit: 3 });
  });
});

describe("estimates", () => {
  it("counts calls as ceil(n / batch) per test per run", () => {
    // compass has 62 propositions, sapply has 46.
    expect(estimateCalls(1, ["compass"], 12)).toBe(6);
    expect(estimateCalls(1, ["sapply"], 12)).toBe(4);
    expect(estimateCalls(3, ["compass", "sapply"], 12)).toBe(30);
    expect(estimateCalls(2, ["compass"], 62)).toBe(2);
  });

  it("rejects unknown tests and bad batch sizes", () => {
    expect(() => estimateCalls(1, ["nope"], 12)).toThrow(/Unknown test/);
    expect(() => estimateCalls(1, ["compass"], 0)).toThrow(/batch size/);
  });

  it("estimates input tokens as round(chars / 3.5) per call", () => {
    expect(estimateInputTokens(3500, 4)).toBe(4000);
    expect(estimateInputTokens(10, 3)).toBe(9);
    expect(estimateInputTokens(0, 5)).toBe(0);
  });
});

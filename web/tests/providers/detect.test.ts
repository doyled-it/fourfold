import { describe, expect, it } from "vitest";
import { detectConfidence, detectProvider } from "../../src/providers/detect";

describe("detectProvider", () => {
  it("checks sk-ant- before sk-", () => {
    expect(detectProvider("sk-ant-api03-abcdef")).toBe("anthropic");
  });
  it("checks sk-or- before sk-", () => {
    expect(detectProvider("sk-or-v1-abcdef")).toBe("openrouter");
  });
  it("recognises current OpenAI key forms", () => {
    expect(detectProvider("sk-proj-abc")).toBe("openai");
    expect(detectProvider("sk-svcacct-abc")).toBe("openai");
    expect(detectProvider("sk-admin-abc")).toBe("openai");
  });
  it("recognises Google keys", () => {
    expect(detectProvider("AIzaSyAbcdef")).toBe("gemini");
  });
  it("treats bare sk- as OpenAI", () => {
    expect(detectProvider("sk-abcdef123456")).toBe("openai");
  });
  it("trims whitespace", () => {
    expect(detectProvider("  \n sk-ant-api03-abc \t")).toBe("anthropic");
  });
  it("returns null for empty, blank and unknown keys", () => {
    expect(detectProvider("")).toBeNull();
    expect(detectProvider("   ")).toBeNull();
    expect(detectProvider("hello")).toBeNull();
    expect(detectProvider("sk-")).toBeNull();
    expect(detectProvider("aiza-lowercase")).toBeNull();
  });
});

describe("detectConfidence", () => {
  it("is high for the documented prefixes", () => {
    expect(detectConfidence("sk-ant-x1")).toBe("high");
    expect(detectConfidence("sk-or-v1-x")).toBe("high");
    expect(detectConfidence("sk-proj-x")).toBe("high");
    expect(detectConfidence("AIzaSyX")).toBe("high");
  });
  it("is medium for bare sk-", () => {
    expect(detectConfidence(" sk-legacy1234 ")).toBe("medium");
  });
  it("is null when nothing matches", () => {
    expect(detectConfidence("nope")).toBeNull();
    expect(detectConfidence("")).toBeNull();
  });
});

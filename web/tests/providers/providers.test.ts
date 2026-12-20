import { describe, expect, it } from "vitest";
import { PROVIDERS, PROVIDER_IDS, providerInfo } from "../../src/providers/providers";

describe("provider table", () => {
  it("lists the four providers with default models", () => {
    expect(PROVIDER_IDS).toEqual(["anthropic", "openrouter", "gemini", "openai"]);
    expect(providerInfo("anthropic").defaultModel).toBe("claude-sonnet-5-5");
    expect(providerInfo("openrouter").defaultModel).toBe("anthropic/claude-sonnet-5-5");
    expect(providerInfo("gemini").defaultModel).toBe("gemini-2.5-flash");
    expect(providerInfo("openai").defaultModel).toBe("gpt-4.1-mini");
  });
  it("marks only OpenAI as not proven direct", () => {
    expect(PROVIDERS.filter((p) => !p.direct).map((p) => p.id)).toEqual(["openai"]);
  });
  it("has suggestions and a key hint for each", () => {
    for (const p of PROVIDERS) {
      expect(p.label).not.toBe("");
      expect(p.suggestedModels.length).toBeGreaterThan(0);
      expect(p.keyHint).not.toBe("");
    }
    expect(providerInfo("anthropic").suggestedModels).toEqual(["claude-haiku-5-5", "claude-opus-5-5"]);
  });
  it("uses no em dashes", () => {
    expect(JSON.stringify(PROVIDERS)).not.toContain(String.fromCharCode(0x2014));
  });
});

import { describe, expect, it } from "vitest";
import fixture from "./fixtures/direct_prompt_fixture.json";
import { data } from "../src/scoring/data";
import { buildDirectPrompt } from "../src/scoring/directRun";

describe("buildDirectPrompt", () => {
  it("has the fixture's data version", () => {
    expect(fixture.data_version).toBe(data.version);
  });

  for (const c of fixture.cases) {
    it(`is identical to the Python prompt: ${c.prompt_id}, ${c.batch_name}`, () => {
      const prompt = data.direct.prompts[c.prompt_id]!;
      expect(buildDirectPrompt(prompt, c.batch as [number, string][])).toBe(c.expected);
    });
  }
});

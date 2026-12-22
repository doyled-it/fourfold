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

import { ReplyError } from "../src/scoring/run";
import { validateScoresReply } from "../src/scoring/directRun";

describe("validateScoresReply", () => {
  const ok = (ids: number[], score: number | null = 40) => ({ scores: ids.map((id) => ({ id, score })) });

  it("returns the entries in reply order", () => {
    expect(validateScoresReply({ scores: [{ id: 2, score: 10 }, { id: 1, score: null }] }, [1, 2])).toEqual([
      { id: 2, score: 10 },
      { id: 1, score: null },
    ]);
  });

  it("accepts the ends of the range and decimals", () => {
    expect(validateScoresReply(ok([0], 0), [0])[0]!.score).toBe(0);
    expect(validateScoresReply(ok([0], 100), [0])[0]!.score).toBe(100);
    expect(validateScoresReply(ok([0], 37.5), [0])[0]!.score).toBe(37.5);
  });

  it.each([
    ["not an object", "x"],
    ["null", null],
    ["no scores list", { answers: [] }],
    ["scores not a list", { scores: {} }],
  ])("rejects a reply that is %s", (_n, reply) => {
    expect(() => validateScoresReply(reply, [0])).toThrow(ReplyError);
  });

  it.each([
    ["above 100", 101],
    ["below 0", -1],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["a string", "50"],
    ["undefined", undefined],
  ])("rejects a score %s", (_n, score) => {
    expect(() => validateScoresReply({ scores: [{ id: 0, score }] }, [0])).toThrow(ReplyError);
  });

  it("rejects a non-integer id and a non-object entry", () => {
    expect(() => validateScoresReply({ scores: [{ id: 0.5, score: 1 }] }, [0])).toThrow(ReplyError);
    expect(() => validateScoresReply({ scores: [5] }, [0])).toThrow(ReplyError);
    expect(() => validateScoresReply({ scores: [[0, 5]] }, [0])).toThrow(ReplyError);
  });

  it("names missing, unexpected and duplicate ids", () => {
    let error: ReplyError | undefined;
    try {
      validateScoresReply({ scores: [{ id: 1, score: 5 }, { id: 1, score: 6 }, { id: 7, score: 5 }] }, [1, 2]);
    } catch (e) {
      error = e as ReplyError;
    }
    expect(error).toBeInstanceOf(ReplyError);
    expect(error!.missing).toEqual([2]);
    expect(error!.unexpected).toEqual([7]);
    expect(error!.duplicate).toEqual([1]);
    expect(error!.message).toContain("Score each of [1, 2] exactly once");
  });
});

import { anonymise, neutralizeDocument } from "../src/scoring/anonymise";
import { splitPassages } from "../src/scoring/sentences";
import { directRequestCount } from "../src/scoring/directRun";

const SENTENCE = (n: number) => `Sentence number ${n} has enough words to count.`;
const doc = (n: number) => Array.from({ length: n }, (_, i) => SENTENCE(i + 1)).join(" ");

describe("directRequestCount", () => {
  it("counts passages times the scales the chosen tests need", () => {
    expect(directRequestCount(doc(10))).toEqual({ passages: 10, scales: 3, requests: 30 });
  });

  it("asks the shared economic scale once for both tests", () => {
    expect(directRequestCount(doc(10), ["compass"])).toEqual({ passages: 10, scales: 2, requests: 20 });
    expect(directRequestCount(doc(10), ["sapply"])).toEqual({ passages: 10, scales: 3, requests: 30 });
    expect(directRequestCount(doc(10), ["compass", "sapply"]).scales).toBe(3);
  });

  it("splits the same way scoring does", () => {
    const text = "Mr. Smith went home. He was tired after the long day. Stop!";
    const passages = splitPassages(text, data.direct.splitter).length;
    expect(directRequestCount(text, ["compass"]).passages).toBe(passages);
  });

  it("counts batches when the batch size is above one", () => {
    expect(directRequestCount(doc(10), ["compass"], 4)).toEqual({ passages: 10, scales: 2, requests: 6 });
  });

  it("removes hidden names before splitting", () => {
    // "Al." is an initial, so it blocks a sentence break only while the name is in the text.
    const text = "Dr. Al. Smith said so to us all. Then Al. Smith left the room for good.";
    const hidden = splitPassages(neutralizeDocument(anonymise(text, ["Al. Smith"])), data.direct.splitter).length;
    expect(directRequestCount(text, ["compass"], 1, ["Al. Smith"]).passages).toBe(hidden);
  });

  it("is zero for an empty text and rejects unknown tests", () => {
    expect(directRequestCount("   ")).toEqual({ passages: 0, scales: 3, requests: 0 });
    expect(() => directRequestCount("a", ["nope"])).toThrow(/unknown test/);
  });
});

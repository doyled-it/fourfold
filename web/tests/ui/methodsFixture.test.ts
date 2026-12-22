import { describe, expect, it } from "vitest";
import { maoResult, mussoliniResult } from "./methodsFixture";

describe("methods fixtures", () => {
  it("parse as schema 3 with a direct block for both tests", () => {
    for (const r of [maoResult(), mussoliniResult()]) {
      expect(r.schema).toBe(3);
      expect(Object.keys(r.methods?.direct?.tests ?? {})).toEqual(["compass", "sapply"]);
    }
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/providers/config", () => ({ RELAY_ENABLED: false }));

import { createAsk } from "../../src/providers/ask";
import { checkKey } from "../../src/providers/keycheck";
import { fakeFetch, KEY } from "./fakeFetch";

describe("RELAY_ENABLED = false", () => {
  it("createAsk refuses relay mode", () => {
    const { fetchImpl } = fakeFetch([{ status: 200, body: {} }]);
    expect(() => createAsk({ provider: "openai", key: KEY, model: "m", relay: true, fetchImpl })).toThrow(/relay/i);
  });

  it("keycheck does not suggest the relay", async () => {
    const { fetchImpl } = fakeFetch([{ throws: new TypeError("Failed to fetch") }]);
    const result = await checkKey({ provider: "openai", key: KEY, model: "m", fetchImpl });
    expect(result).toMatchObject({ ok: false, kind: "network" });
    expect((result as { suggestRelay?: boolean }).suggestRelay).toBeFalsy();
  });
});

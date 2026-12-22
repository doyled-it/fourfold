import { describe, expect, it } from "vitest";
import { createKeyStore, KEY_STORAGE_KEY } from "../../src/providers/storage";
import { RELAY_ENABLED } from "../../src/providers/config";
import { createState, DIRECT_WARN_REQUESTS, directAvailability, forgetKey, optInRelay, resolveProvider, scoreReadiness, setProvider, syncKey } from "../../src/ui/state";
import { KEY } from "./fixtures";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe("resolveProvider", () => {
  it("prefers the override, then the key prefix", () => {
    const s = createState();
    expect(resolveProvider(s, KEY)).toBe("anthropic");
    expect(resolveProvider(s, "")).toBeNull();
    setProvider(s, "gemini");
    expect(resolveProvider(s, KEY)).toBe("gemini");
  });
});

describe("relay opt-in", () => {
  it("is off until the visitor opts in, and only for OpenAI", () => {
    const s = createState();
    expect(s.relay).toBe(false);
    setProvider(s, "anthropic");
    expect(optInRelay(s, "anthropic")).toBe(false);
    expect(s.relay).toBe(false);
    if (RELAY_ENABLED) {
      expect(optInRelay(s, "openai")).toBe(true);
      expect(s.relay).toBe(true);
    }
  });
  it("resets when the provider changes away from OpenAI", () => {
    const s = createState();
    s.relay = true;
    s.relayOffer = true;
    setProvider(s, "gemini");
    expect(s.relay).toBe(false);
    expect(s.relayOffer).toBe(false);
  });
});

describe("forget my key", () => {
  it("clears memory, storage, relay, remember and the key check", () => {
    const storage = memoryStorage();
    const store = createKeyStore(storage);
    const s = createState();
    s.remember = true;
    syncKey(s, store, "anthropic", KEY);
    expect(storage.getItem(KEY_STORAGE_KEY)).toContain(KEY);
    s.relay = true;
    s.relayOffer = true;
    s.keyCheck = { status: "ok", message: "Key works." };
    forgetKey(s, store);
    expect(store.load()).toBeNull();
    expect(storage.getItem(KEY_STORAGE_KEY)).toBeNull();
    expect(s.relay).toBe(false);
    expect(s.relayOffer).toBe(false);
    expect(s.remember).toBe(false);
    expect(s.keyCheck.status).toBe("idle");
  });
});

describe("syncKey", () => {
  it("keeps the key in memory only by default", () => {
    const storage = memoryStorage();
    const store = createKeyStore(storage);
    const s = createState();
    syncKey(s, store, "anthropic", KEY);
    expect(storage.length).toBe(0);
    expect(store.load()?.key).toBe(KEY);
  });
  it("writes through the store when remember is ticked and removes it when unticked", () => {
    const storage = memoryStorage();
    const store = createKeyStore(storage);
    const s = createState();
    s.remember = true;
    syncKey(s, store, "anthropic", KEY);
    expect(storage.getItem(KEY_STORAGE_KEY)).not.toBeNull();
    s.remember = false;
    syncKey(s, store, "anthropic", KEY);
    expect(storage.getItem(KEY_STORAGE_KEY)).toBeNull();
    expect(store.load()?.key).toBe(KEY);
  });
  it("forgets when the input is emptied", () => {
    const store = createKeyStore(memoryStorage());
    const s = createState();
    syncKey(s, store, "anthropic", KEY);
    syncKey(s, store, null, "  ");
    expect(store.load()).toBeNull();
  });
  it("sets remember to false when storage refuses", () => {
    const store = createKeyStore(null);
    const s = createState();
    s.remember = true;
    syncKey(s, store, "anthropic", KEY);
    expect(s.remember).toBe(false);
    expect(s.notices).toContain("This browser would not save the key. It is kept in memory for this visit only.");
  });
});

describe("scoreReadiness", () => {
  const ok = { chars: 100, limit: 1000, key: KEY, provider: "anthropic" as const, model: "claude-sonnet-5-5", running: false };
  it("is ok with a document and a key", () => {
    expect(scoreReadiness(ok)).toEqual({ ok: true, reason: "" });
  });
  it("gives one plain reason per gap", () => {
    expect(scoreReadiness({ ...ok, chars: 0 }).reason).toMatch(/document/i);
    expect(scoreReadiness({ ...ok, chars: 2000 }).reason).toMatch(/trim/i);
    expect(scoreReadiness({ ...ok, key: "" }).reason).toMatch(/key/i);
    expect(scoreReadiness({ ...ok, provider: null }).reason).toMatch(/provider/i);
    expect(scoreReadiness({ ...ok, model: " " }).reason).toMatch(/model/i);
    expect(scoreReadiness({ ...ok, running: true }).ok).toBe(false);
  });
});

describe("direct placement opt-in", () => {
  it("starts unchecked", () => {
    expect(createState().direct).toBe(false);
  });
  it("is available when there is text and relay is off", () => {
    expect(directAvailability({ chars: 100, relay: false })).toEqual({ enabled: true, reason: "" });
  });
  it("is disabled with a reason when there is no text", () => {
    const a = directAvailability({ chars: 0, relay: false });
    expect(a.enabled).toBe(false);
    expect(a.reason).toMatch(/Add a text in step 1/);
  });
  it("is disabled with a reason in relay mode, naming the rate limit", () => {
    const a = directAvailability({ chars: 100, relay: true });
    expect(a.enabled).toBe(false);
    expect(a.reason).toMatch(/relay/i);
    expect(a.reason).toMatch(/30 requests a minute/);
  });
  it("warns above 500 requests", () => {
    expect(DIRECT_WARN_REQUESTS).toBe(500);
  });
});

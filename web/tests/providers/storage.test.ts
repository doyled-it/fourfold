import { describe, expect, it } from "vitest";
import { createKeyStore, KEY_STORAGE_KEY, PREFS_STORAGE_KEY } from "../../src/providers/storage";

class MemStorage implements Storage {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

class ThrowingStorage extends MemStorage {
  override getItem(): string | null {
    throw new Error("denied");
  }
  override setItem(): void {
    throw new Error("quota");
  }
  override removeItem(): void {
    throw new Error("denied");
  }
}

describe("KeyStore", () => {
  it("uses the documented storage names", () => {
    expect(KEY_STORAGE_KEY).toBe("fourfold.key");
    expect(PREFS_STORAGE_KEY).toBe("fourfold.prefs");
  });

  it("does not write the key until remember is called", () => {
    const s = new MemStorage();
    const store = createKeyStore(s);
    store.set("anthropic", "sk-ant-x");
    expect(s.length).toBe(0);
    expect(store.load()).toEqual({ provider: "anthropic", key: "sk-ant-x" });
    store.savePrefs({ provider: "anthropic", model: "m" });
    expect(s.getItem("fourfold.key")).toBeNull();
  });

  it("remember writes JSON and a new store loads it", () => {
    const s = new MemStorage();
    createKeyStore(s).remember("openai", "sk-proj-abc");
    expect(JSON.parse(s.getItem("fourfold.key") as string)).toEqual({ provider: "openai", key: "sk-proj-abc" });
    expect(createKeyStore(s).load()).toEqual({ provider: "openai", key: "sk-proj-abc" });
  });

  it("forget clears storage and memory but leaves prefs", () => {
    const s = new MemStorage();
    const store = createKeyStore(s);
    store.remember("gemini", "AIzaSyX");
    store.savePrefs({ provider: "gemini", model: "gemini-2.5-flash" });
    store.forget();
    expect(s.getItem("fourfold.key")).toBeNull();
    expect(store.load()).toBeNull();
    expect(store.loadPrefs()).toEqual({ provider: "gemini", model: "gemini-2.5-flash" });
  });

  it("forget clears memory even when storage throws", () => {
    const store = createKeyStore(new ThrowingStorage());
    store.set("openai", "sk-abc12345");
    store.forget();
    expect(store.load()).toBeNull();
  });

  it("tolerates throwing storage on every call", () => {
    const store = createKeyStore(new ThrowingStorage());
    expect(store.remember("openai", "sk-abc12345")).toBe(false);
    expect(store.load()).toEqual({ provider: "openai", key: "sk-abc12345" });
    expect(() => store.savePrefs({ provider: "openai", model: "m" })).not.toThrow();
    expect(createKeyStore(new ThrowingStorage()).load()).toBeNull();
    expect(createKeyStore(new ThrowingStorage()).loadPrefs()).toBeNull();
  });

  it("works with no storage at all", () => {
    const store = createKeyStore(null);
    expect(store.remember("openai", "sk-abc12345")).toBe(false);
    expect(store.load()?.key).toBe("sk-abc12345");
  });

  it("ignores corrupt or malformed stored values", () => {
    const s = new MemStorage();
    s.setItem("fourfold.key", "{not json");
    s.setItem("fourfold.prefs", JSON.stringify({ provider: "nope", model: 3 }));
    const store = createKeyStore(s);
    expect(store.load()).toBeNull();
    expect(store.loadPrefs()).toBeNull();
    s.setItem("fourfold.key", JSON.stringify({ provider: "mystery", key: "k" }));
    expect(createKeyStore(s).load()).toBeNull();
  });
});

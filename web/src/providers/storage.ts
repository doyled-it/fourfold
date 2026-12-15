import { isProviderId } from "./providers";
import type { ProviderId } from "./types";

export const KEY_STORAGE_KEY = "fourfold.key";
export const PREFS_STORAGE_KEY = "fourfold.prefs";

export interface StoredKey {
  provider: ProviderId;
  key: string;
}

export interface Prefs {
  provider: ProviderId;
  model: string;
}

export interface KeyStore {
  /** Hold a key in memory only. Nothing is written to storage. */
  set(provider: ProviderId, key: string): void;
  /** Write the key to storage as well. Returns false when storage refused it. */
  remember(provider: ProviderId, key: string): boolean;
  /** The key in memory, else the one in storage. */
  load(): StoredKey | null;
  /** Remove the key from storage and from memory. Prefs are left alone. */
  forget(): void;
  savePrefs(prefs: Prefs): void;
  loadPrefs(): Prefs | null;
}

function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readJson(storage: Storage | null, name: string): unknown {
  try {
    const raw = storage?.getItem(name);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

/** A key store. The key lives in memory unless `remember` is called. `storage` is injectable for tests. */
export function createKeyStore(storage: Storage | null = defaultStorage()): KeyStore {
  let memory: StoredKey | null = null;

  return {
    set(provider, key) {
      memory = { provider, key };
    },
    remember(provider, key) {
      memory = { provider, key };
      try {
        if (storage === null) return false;
        storage.setItem(KEY_STORAGE_KEY, JSON.stringify({ provider, key }));
        return true;
      } catch {
        return false;
      }
    },
    load() {
      if (memory !== null) return memory;
      const value = readJson(storage, KEY_STORAGE_KEY) as Partial<StoredKey> | null;
      if (value && isProviderId(value.provider) && typeof value.key === "string" && value.key !== "") {
        memory = { provider: value.provider, key: value.key };
      }
      return memory;
    },
    forget() {
      memory = null;
      try {
        storage?.removeItem(KEY_STORAGE_KEY);
      } catch {
        // storage can throw; the in-memory copy is already gone
      }
    },
    savePrefs(prefs) {
      try {
        storage?.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
      } catch {
        // ignore
      }
    },
    loadPrefs() {
      const value = readJson(storage, PREFS_STORAGE_KEY) as Partial<Prefs> | null;
      if (value && isProviderId(value.provider) && typeof value.model === "string") {
        return { provider: value.provider, model: value.model };
      }
      return null;
    },
  };
}

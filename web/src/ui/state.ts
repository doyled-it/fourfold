// The page's one state object and the small transitions the tests pin down.
// The API key is never kept here: it lives in the input element and the key
// store, so a render of this object can never show it.
import { RELAY_ENABLED } from "../providers/config";
import { detectProvider } from "../providers/detect";
import type { KeyStore } from "../providers/storage";
import type { ProviderId } from "../providers/types";
import type { ResultDict } from "../scoring/aggregate";
import type { Failure } from "./errors";

export type DocMode = "paste" | "file" | "url";

export interface AppState {
  docMode: DocMode;
  text: string;
  source: string | null;
  warnings: string[];
  extracting: boolean;
  extractError: string | null;
  /** The visitor's choice of provider; null means use the one the key suggests. */
  providerOverride: ProviderId | null;
  model: string;
  remember: boolean;
  relay: boolean;
  relayOffer: boolean;
  keyCheck: { status: "idle" | "checking" | "ok" | "failed"; message?: string };
  notices: string[];
  runs: number;
  hide: string;
  /** The opt-in for direct placement. Never remembered between visits. */
  direct: boolean;
  run: { status: "idle" | "running" | "failed"; done: number; total: number; label: string; failure: Failure | null; note: string | null; failedStage: "questionnaire" | "direct" | null };
  result: ResultDict | null;
  tab: string;
  loadError: string | null;
}

export function createState(): AppState {
  return {
    docMode: "paste",
    text: "",
    source: null,
    warnings: [],
    extracting: false,
    extractError: null,
    providerOverride: null,
    model: "",
    remember: false,
    relay: false,
    relayOffer: false,
    keyCheck: { status: "idle" },
    notices: [],
    runs: 3,
    hide: "",
    direct: false,
    run: { status: "idle", done: 0, total: 0, label: "", failure: null, note: null, failedStage: null },
    result: null,
    tab: "compass",
    loadError: null,
  };
}

/** The override if there is one, else what the key's prefix suggests. */
export function resolveProvider(state: AppState, key: string): ProviderId | null {
  return state.providerOverride ?? detectProvider(key);
}

/** Choose a provider by hand (null goes back to detection). Relay only exists for OpenAI. */
export function setProvider(state: AppState, provider: ProviderId | null): void {
  state.providerOverride = provider;
  state.keyCheck = { status: "idle" };
  if (provider !== null && provider !== "openai") {
    state.relay = false;
    state.relayOffer = false;
  }
}

/** The visitor clicked "Use relay for this session". Returns whether relay is now on. */
export function optInRelay(state: AppState, provider: ProviderId | null): boolean {
  if (!RELAY_ENABLED || provider !== "openai") return false;
  state.relay = true;
  state.relayOffer = true;
  state.keyCheck = { status: "idle" };
  return true;
}

/** "Forget my key": memory, storage, relay and the stored choice all go. */
export function forgetKey(state: AppState, store: KeyStore): void {
  store.forget();
  state.relay = false;
  state.relayOffer = false;
  state.remember = false;
  state.keyCheck = { status: "idle" };
  state.run = { ...state.run, failure: null };
}

export const STORAGE_REFUSED = "This browser would not save the key. It is kept in memory for this visit only.";

/**
 * Keep the key store in step with the input and the remember box. Called with
 * the input's current value, never with a stored copy of it.
 */
export function syncKey(state: AppState, store: KeyStore, provider: ProviderId | null, key: string): void {
  const trimmed = key.trim();
  state.notices = state.notices.filter((n) => n !== STORAGE_REFUSED);
  if (trimmed === "" || provider === null) {
    store.forget();
    return;
  }
  if (state.remember) {
    if (!store.remember(provider, trimmed)) {
      state.remember = false;
      store.set(provider, trimmed);
      state.notices.push(STORAGE_REFUSED);
    }
  } else {
    store.forget();
    store.set(provider, trimmed);
  }
}

export interface Readiness {
  ok: boolean;
  reason: string;
}

export function scoreReadiness(input: {
  chars: number;
  limit: number;
  key: string;
  provider: ProviderId | null;
  model: string;
  running: boolean;
}): Readiness {
  if (input.running) return { ok: false, reason: "A run is in progress." };
  if (input.chars === 0) return { ok: false, reason: "Add a document first." };
  if (input.chars > input.limit) return { ok: false, reason: "The document is over the limit for this model. Trim it first." };
  if (input.key.trim() === "") return { ok: false, reason: "Enter your API key." };
  if (input.provider === null) return { ok: false, reason: "Choose a provider, because the key does not say which one it is for." };
  if (input.model.trim() === "") return { ok: false, reason: "Enter a model name." };
  return { ok: true, reason: "" };
}

/** Above this many direct requests the Score tab shows the stronger note. */
export const DIRECT_WARN_REQUESTS = 500;

/** Whether the direct placement checkbox can be used, and why not when it cannot. */
export function directAvailability(input: { chars: number; relay: boolean }): { enabled: boolean; reason: string } {
  if (input.chars === 0) return { enabled: false, reason: "Add a text in step 1 to see how many requests direct placement needs." };
  if (input.relay) {
    return {
      enabled: false,
      reason: "Not available in relay mode. The relay allows 30 requests a minute, and direct placement needs hundreds. Turn relay off to use it.",
    };
  }
  return { enabled: true, reason: "" };
}

/** How long the request count waits after the text or the hidden names change. */
export const DIRECT_COUNT_DEBOUNCE_MS = 250;

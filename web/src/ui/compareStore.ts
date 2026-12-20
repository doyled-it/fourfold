// The comparison sets, in memory only. Nothing here touches web storage or the
// network, so a reload empties the comparison on purpose. This file is part of
// the first page load (the Score tab adds to it), so it stays small and pure.
import type { ResultDict } from "../scoring/aggregate";

export const MAX_SETS = 8;
export const MAX_NAME = 40;

export interface CompareSet {
  id: number;
  /** Colour and marker slot, 0 to 7. It stays with the set until the set is removed. */
  slot: number;
  name: string;
  result: ResultDict;
  visible: boolean;
}

export type AddOutcome = { ok: true; set: CompareSet } | { ok: false; message: string };

export interface CompareStore {
  sets(): readonly CompareSet[];
  isFull(): boolean;
  add(name: string, result: ResultDict): AddOutcome;
  remove(id: number): CompareSet | null;
  /** Returns the name that was stored, or null when the set does not exist. */
  rename(id: number, name: string): string | null;
  setVisible(id: number, visible: boolean): void;
  subscribe(listener: () => void): () => void;
}

/** Trim, collapse runs of whitespace, drop control characters, cap at MAX_NAME characters. */
export function cleanName(raw: string): string {
  const flat = raw.replace(/[\u0000-\u001f\u007f]+/g, (m) => (/[\t\n\r]/.test(m) ? " " : "")).replace(/\s+/g, " ").trim();
  return Array.from(flat).slice(0, MAX_NAME).join("").trim();
}

/** A name nobody else uses: "Essay", then "Essay (2)", "Essay (3)". Case is ignored. */
export function uniqueName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const base = Array.from(name).slice(0, MAX_NAME - suffix.length).join("").trimEnd();
    const candidate = `${base}${suffix}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/** The file name without its extension, unless it is the generic download name; else the document source. */
export function defaultSetName(result: ResultDict, fileName: string | null): string {
  if (fileName !== null) {
    const base = cleanName(fileName.replace(/\.[A-Za-z0-9]{1,8}$/, ""));
    if (base !== "" && !/^fourfold-result(\s*\(\d+\))?$/i.test(base)) return base;
  }
  const source = cleanName(result.source ?? "");
  return source !== "" ? source : "Result";
}

export function createCompareStore(): CompareStore {
  let sets: CompareSet[] = [];
  let nextId = 1;
  const listeners = new Set<() => void>();
  const emit = (): void => {
    for (const l of [...listeners]) l();
  };
  const namesExcept = (id: number | null): string[] => sets.filter((s) => s.id !== id).map((s) => s.name);

  return {
    sets: () => sets,
    isFull: () => sets.length >= MAX_SETS,
    add(name, result) {
      if (sets.length >= MAX_SETS) {
        return { ok: false, message: `The comparison holds ${MAX_SETS} sets and is full. Remove one to add another.` };
      }
      const used = new Set(sets.map((s) => s.slot));
      let slot = 0;
      while (used.has(slot)) slot++;
      const cleaned = cleanName(name) || "Result";
      const set: CompareSet = { id: nextId++, slot, name: uniqueName(cleaned, namesExcept(null)), result, visible: true };
      sets = [...sets, set];
      emit();
      return { ok: true, set };
    },
    remove(id) {
      const found = sets.find((s) => s.id === id) ?? null;
      if (!found) return null;
      sets = sets.filter((s) => s.id !== id);
      emit();
      return found;
    },
    rename(id, name) {
      const found = sets.find((s) => s.id === id);
      if (!found) return null;
      const cleaned = cleanName(name);
      if (cleaned === "") return found.name;
      const next = uniqueName(cleaned, namesExcept(id));
      if (next !== found.name) {
        sets = sets.map((s) => (s.id === id ? { ...s, name: next } : s));
        emit();
      }
      return next;
    },
    setVisible(id, visible) {
      const found = sets.find((s) => s.id === id);
      if (!found || found.visible === visible) return;
      sets = sets.map((s) => (s.id === id ? { ...s, visible } : s));
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

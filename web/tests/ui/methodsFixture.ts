// Result files with both methods, from the numbers in the approved mockup (Mao and
// Mussolini, Political Compass). The SapplyValues numbers and the sample sentences are invented.
import { expect } from "vitest";
import type { ResultDict } from "../../src/scoring/aggregate";
import { parseResultFile } from "../../src/ui/resultFile";
import mao from "../fixtures/methods_mao.json";
import mussolini from "../fixtures/methods_mussolini.json";

function load(raw: unknown): ResultDict {
  const r = parseResultFile(JSON.stringify(raw));
  expect(r.ok).toBe(true);
  if (!r.ok) throw new Error(r.message);
  return r.result;
}

export const maoResult = (): ResultDict => load(mao);
export const mussoliniResult = (): ResultDict => load(mussolini);

// Read and write result files. The page reads the CLI's schema 2 and 3 objects (a
// schema 3 file adds a methods block, which this page ignores for now) and writes
// the schema 2 shape back, so a download works with the command line tools.
import type { AxisResult, PropositionResult, ResultDict, TestResult } from "../scoring/aggregate";
import { READABLE_SCHEMAS, SCHEMA_VERSION } from "../scoring/aggregate";

export type ParseOutcome = { ok: true; result: ResultDict } | { ok: false; message: string };

// A result file is untrusted input. Every field the page renders is checked, and
// the page gets a clean copy built from known keys only, so extra keys, prototype
// keys and absurd sizes never reach the render code.
export const MAX_FILE_CHARS = 5_000_000;
const MAX_TESTS = 8;
const MAX_AXES = 8;
const MAX_PROPOSITIONS = 2_000;
const MAX_PER_RUN = 100;
const MAX_REASONS = 100;
const MAX_KEYS = 50;
const MAX_TEXT = 20_000;
const MAX_RUNS = 100;
const RESERVED = new Set(["__proto__", "constructor", "prototype"]);

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isCount = (v: unknown): v is number => isNum(v) && v >= 0;
const isStr = (v: unknown): v is string => typeof v === "string" && v.length <= MAX_TEXT;
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const numOrNull = (v: unknown): v is number | null => v === null || isNum(v);
const strOrNull = (v: unknown): v is string | null => v === null || isStr(v);

/** Own keys of a keyed object, or null when it has a reserved key or too many keys. */
function keysOf(v: Record<string, unknown>, max: number): string[] | null {
  const keys = Object.keys(v);
  return keys.length <= max && !keys.some((k) => RESERVED.has(k)) ? keys : null;
}

function counts(v: unknown): Record<string, number> | null {
  if (!isObject(v)) return null;
  const keys = keysOf(v, MAX_KEYS);
  if (!keys) return null;
  const out: Record<string, number> = {};
  for (const k of keys) {
    const n = v[k];
    if (!isCount(n)) return null;
    out[k] = n;
  }
  return out;
}

function cleanAxis(a: unknown): AxisResult | null {
  if (!isObject(a)) return null;
  const { mean, spread, min, max, per_run, evidence_share, range, thin, low_confidence, not_enough_evidence } = a;
  if (!numOrNull(mean) || !numOrNull(spread) || !numOrNull(min) || !numOrNull(max)) return null;
  if (!isNum(evidence_share)) return null;
  if (!Array.isArray(per_run) || per_run.length > MAX_PER_RUN || !per_run.every(numOrNull)) return null;
  if (range !== null && !(Array.isArray(range) && range.length === 2 && isNum(range[0]) && isNum(range[1]))) return null;
  if (!isBool(thin) || !isBool(low_confidence) || !isBool(not_enough_evidence)) return null;
  return {
    mean,
    spread,
    min,
    max,
    per_run: [...per_run],
    evidence_share,
    range: range === null ? null : [range[0] as number, range[1] as number],
    thin,
    low_confidence,
    not_enough_evidence,
  };
}

function cleanProposition(p: unknown): PropositionResult | null {
  if (!isObject(p)) return null;
  const c = counts(p["counts"]);
  const b = counts(p["basis_counts"]);
  const g = counts(p["guessed"]);
  if (!isNum(p["id"]) || !isStr(p["text"]) || !c || !b || !g) return null;
  if (!strOrNull(p["modal"]) || !strOrNull(p["quote"])) return null;
  return { id: p["id"], text: p["text"], counts: c, basis_counts: b, guessed: g, modal: p["modal"], quote: p["quote"] };
}

function cleanTest(t: unknown): TestResult | null {
  if (!isObject(t) || !isStr(t["name"]) || !isBool(t["low_confidence"]) || !isCount(t["quotes_unverified"])) return null;
  const rawAxes = t["axes"];
  const reasons = t["reasons"];
  const props = t["propositions"];
  if (!isObject(rawAxes) || !Array.isArray(reasons) || !Array.isArray(props)) return null;
  if (reasons.length > MAX_REASONS || !reasons.every(isStr)) return null;
  if (props.length > MAX_PROPOSITIONS) return null;
  const axisKeys = keysOf(rawAxes, MAX_AXES);
  if (!axisKeys || axisKeys.length === 0) return null;
  const axes: Record<string, AxisResult> = {};
  for (const k of axisKeys) {
    const a = cleanAxis(rawAxes[k]);
    if (!a) return null;
    axes[k] = a;
  }
  const propositions: PropositionResult[] = [];
  for (const p of props) {
    const clean = cleanProposition(p);
    if (!clean) return null;
    propositions.push(clean);
  }
  return {
    name: t["name"],
    low_confidence: t["low_confidence"],
    reasons: [...(reasons as string[])],
    quotes_unverified: t["quotes_unverified"],
    axes,
    propositions,
  };
}

export function parseResultFile(text: string): ParseOutcome {
  if (text.length > MAX_FILE_CHARS) {
    return { ok: false, message: "This file is too large to be a fourfold result." };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, message: "This file is not valid JSON, so it cannot be a fourfold result." };
  }
  const first = Array.isArray(value) ? value[0] : value;
  if (!isObject(first) || !("schema" in first)) {
    return { ok: false, message: "This is not a fourfold result file. It has no schema field." };
  }
  const schema = first["schema"];
  if (typeof schema !== "number" || !READABLE_SCHEMAS.includes(schema)) {
    return {
      ok: false,
      message: `This file uses result schema ${String(schema)}. This page reads schema ${READABLE_SCHEMAS.join(" and ")}.`,
    };
  }
  const malformed = { ok: false, message: `This file claims schema ${schema} but its tests are missing or malformed.` } as const;
  const rawTests = first["tests"];
  const testKeys = isObject(rawTests) ? keysOf(rawTests, MAX_TESTS) : null;
  if (!isObject(rawTests) || !testKeys || testKeys.length === 0) return malformed;
  const tests: Record<string, TestResult> = {};
  for (const k of testKeys) {
    const t = cleanTest(rawTests[k]);
    if (!t) return malformed;
    tests[k] = t;
  }
  const { source, model, runs, seed } = first;
  if (!strOrNull(source) || !strOrNull(model) || !isNum(runs) || !Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS || !isNum(seed)) {
    return { ok: false, message: `This file claims schema ${schema} but its header (source, model, runs or seed) is malformed.` };
  }
  return { ok: true, result: { schema: SCHEMA_VERSION, source, model, runs, seed, tests } };
}

export function resultFileName(): string {
  return "fourfold-result.json";
}

export function serialiseResult(result: ResultDict): string {
  return `${JSON.stringify(result, null, 2)}\n`;
}

// Read and write result files. The page reads the CLI's schema 2 and 3 objects. A
// schema 3 file adds a methods block; its `methods.direct` block (direct passage
// placement) is read, and other methods are ignored. The page writes schema 2
// when there is no direct block and schema 3 when there is, exactly as the CLI
// does, so a download works with the command line tools.
import type { AxisResult, PropositionResult, ResultDict, TestResult } from "../scoring/aggregate";
import { applyFloor, DIRECT_SCHEMA_VERSION, READABLE_SCHEMAS, SCHEMA_VERSION } from "../scoring/aggregate";
import type { DirectAxis, DirectBlock, DirectSample, DirectTestResult } from "../scoring/direct";
import { applyDirectFloor } from "../scoring/direct";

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
const MAX_SAMPLES = 500;
const MAX_SAMPLE_TEXT = 2_000;
const MAX_PROMPT_ID = 40;
const MAX_COUNT = 10_000_000;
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

const isInt = (v: unknown, max = MAX_COUNT): v is number => isNum(v) && Number.isInteger(v) && v >= 0 && v <= max;

function cleanDirectAxis(a: unknown): DirectAxis | null {
  if (!isObject(a)) return null;
  const base = cleanAxis(a);
  if (!base) return null;
  const { n_scored, n_passages, passage_sd } = a;
  if (!isInt(n_scored) || !isInt(n_passages) || n_scored > n_passages || !numOrNull(passage_sd)) return null;
  return { ...base, n_scored, n_passages, passage_sd };
}

function cleanDirectTest(t: unknown): DirectTestResult | null {
  if (!isObject(t) || !isStr(t["name"]) || !isBool(t["low_confidence"])) return null;
  const rawAxes = t["axes"];
  const reasons = t["reasons"];
  if (!isObject(rawAxes) || !Array.isArray(reasons) || reasons.length > MAX_REASONS || !reasons.every(isStr)) return null;
  const axisKeys = keysOf(rawAxes, MAX_AXES);
  if (!axisKeys || axisKeys.length === 0) return null;
  const axes: Record<string, DirectAxis> = {};
  for (const k of axisKeys) {
    const a = cleanDirectAxis(rawAxes[k]);
    if (!a) return null;
    axes[k] = a;
  }
  return { name: t["name"], low_confidence: t["low_confidence"], reasons: [...(reasons as string[])], axes };
}

function cleanSample(s: unknown): DirectSample | null {
  if (!isObject(s)) return null;
  const { prompt, id, text, score } = s;
  if (typeof prompt !== "string" || prompt === "" || prompt.length > MAX_PROMPT_ID || RESERVED.has(prompt)) return null;
  if (!isInt(id) || !isStr(text) || !isNum(score) || score < 0 || score > 100) return null;
  return { prompt, id, text: text.length > MAX_SAMPLE_TEXT ? text.slice(0, MAX_SAMPLE_TEXT) : text, score };
}

/** The `methods.direct` block, rebuilt from known keys, or null when anything in it is off. */
function cleanDirect(d: unknown): DirectBlock | null {
  if (!isObject(d)) return null;
  const { model, prompt_version, batch_size, calls, seed, passages } = d;
  if (!strOrNull(model) || !isInt(prompt_version, 1_000_000) || !isInt(batch_size, 1_000) || batch_size < 1) return null;
  if (!isInt(calls) || !isNum(seed) || !isInt(passages)) return null;
  const rawTests = d["tests"];
  const rawSamples = d["samples"];
  const testKeys = isObject(rawTests) ? keysOf(rawTests, MAX_TESTS) : null;
  if (!isObject(rawTests) || !testKeys || testKeys.length === 0) return null;
  if (!Array.isArray(rawSamples) || rawSamples.length > MAX_SAMPLES) return null;
  const tests: Record<string, DirectTestResult> = {};
  for (const k of testKeys) {
    const t = cleanDirectTest(rawTests[k]);
    if (!t) return null;
    tests[k] = applyDirectFloor(t);
  }
  const samples: DirectSample[] = [];
  for (const s of rawSamples) {
    const clean = cleanSample(s);
    if (!clean) return null;
    samples.push(clean);
  }
  return { model, prompt_version, batch_size, calls, seed, passages, tests, samples };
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
    tests[k] = applyFloor(t);
  }
  const { source, model, runs, seed } = first;
  if (!strOrNull(source) || !strOrNull(model) || !isNum(runs) || !Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS || !isNum(seed)) {
    return { ok: false, message: `This file claims schema ${schema} but its header (source, model, runs or seed) is malformed.` };
  }
  const base = { schema: SCHEMA_VERSION, source, model, runs, seed, tests };
  if (schema !== DIRECT_SCHEMA_VERSION || !("methods" in first)) return { ok: true, result: base };
  const methods = first["methods"];
  if (!isObject(methods)) {
    return { ok: false, message: "This file claims schema 3 but its methods block is malformed." };
  }
  if (!Object.hasOwn(methods, "direct")) return { ok: true, result: base };
  const direct = cleanDirect(methods["direct"]);
  if (!direct) {
    return {
      ok: false,
      message: "This file claims schema 3 but its direct placement block (methods.direct) is malformed, too large or has unexpected values.",
    };
  }
  return { ok: true, result: { ...base, schema: DIRECT_SCHEMA_VERSION, methods: { direct } } };
}

export function resultFileName(): string {
  return "fourfold-result.json";
}

/** Schema 3 with the methods block when there is a direct block, schema 2 without one. */
export function serialiseResult(result: ResultDict): string {
  const { methods, ...rest } = result;
  const direct = methods?.direct;
  const out = direct === undefined ? { ...rest, schema: SCHEMA_VERSION } : { ...rest, schema: DIRECT_SCHEMA_VERSION, methods: { direct } };
  return `${JSON.stringify(out, null, 2)}\n`;
}

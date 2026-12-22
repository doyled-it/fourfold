// Score a document with shuffled, repeated runs. Port of score_document in
// fourfold/scoring/run.py, with the model call injected as `ask` so the web app
// decides how to reach a model.
//
// Each run asks every proposition of each test once, in a fresh random order
// and with the answer options listed in a fresh random order, in batches of a
// few propositions per call. Calls run concurrently, but results are collected
// by run and batch order, so a seed fixes the outcome whatever the timing.
import { aggregate, toResultDict, type ResultDict, type RunOutcome, type TestResult } from "./aggregate";
import { anonymise, neutralizeDocument } from "./anonymise";
import { scoreAnswers, type Judgement } from "./core";
import { answerIds, basisIds, data } from "./data";
import { buildPrompt, makeBatches, scaleLines } from "./prompt";
import { normalise, quoteInText } from "./quote";
import { makeRng, runSeed, shuffle } from "./rng";

export const MAX_RUNS = 7;
export const MAX_BATCH = 30;
const DEFAULT_RUNS = 3;
const DEFAULT_BATCH_SIZE = 12;
const DEFAULT_CONCURRENCY = 3;

/** What a model call is asked for: the questionnaire's `answers` or direct placement's `scores`. */
export type ReplyKind = "answers" | "scores";

/**
 * One model call. `prompt` is the full batch prompt, `ids` the proposition ids
 * (or passage ids) it asks about. Resolve with the parsed JSON reply. `signal` is
 * the caller's abort signal, for cancelling the underlying request. `kind`
 * defaults to "answers".
 */
export type Ask = (prompt: string, ids: number[], signal?: AbortSignal, kind?: ReplyKind) => Promise<unknown>;

export interface ScoreOptions {
  /** Test keys to score. Default: every test. */
  tests?: readonly string[];
  /** Runs per test, 1 to 7. Default 3. */
  runs?: number;
  /** Propositions per call, 1 to 30. Default 12. */
  batchSize?: number;
  /** Fixes every shuffle. Default: a random 32-bit number, recorded in the result. */
  seed?: number;
  source?: string | null;
  /** Names to remove from the text before any prompt. */
  hide?: readonly string[];
  /** The "backend / model" label for the result's `model` field. */
  modelLabel?: string | null;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, label: string) => void;
  /** Model calls in flight at once. Default 3. */
  concurrency?: number;
}

export interface ReplyItem {
  id: number;
  basis: string;
  quote: string;
  answer: string;
}

/** A model reply that does not have exactly the expected shape. Safe to retry. */
export class ReplyError extends Error {
  readonly missing: number[];
  readonly unexpected: number[];
  readonly duplicate: number[];
  /** Shape problems (wrong types or unknown basis or answer values). */
  readonly invalid: string[];

  constructor(
    message: string,
    parts: { missing?: number[]; unexpected?: number[]; duplicate?: number[]; invalid?: string[] } = {},
  ) {
    super(message);
    this.name = "ReplyError";
    this.missing = parts.missing ?? [];
    this.unexpected = parts.unexpected ?? [];
    this.duplicate = parts.duplicate ?? [];
    this.invalid = parts.invalid ?? [];
  }
}

const numbers = (xs: number[]): string => `[${xs.join(", ")}]`;

/**
 * Check a parsed reply like the Python batch model: an `answers` list with
 * exactly one valid entry for each of `ids`. Returns the entries in reply order.
 */
export function validateReply(reply: unknown, ids: readonly number[]): ReplyItem[] {
  if (reply === null || typeof reply !== "object" || !Array.isArray((reply as { answers?: unknown }).answers)) {
    throw new ReplyError('the reply must be a JSON object with an "answers" list', {
      invalid: ['"answers" list missing'],
    });
  }
  const raw = (reply as { answers: unknown[] }).answers;
  const invalid: string[] = [];
  const items: ReplyItem[] = [];
  raw.forEach((entry, index) => {
    const where = `answers[${index}]`;
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      invalid.push(`${where} must be an object`);
      return;
    }
    const e = entry as Record<string, unknown>;
    const before = invalid.length;
    if (typeof e["id"] !== "number" || !Number.isInteger(e["id"])) invalid.push(`${where}.id must be an integer`);
    if (typeof e["basis"] !== "string" || !basisIds.includes(e["basis"])) {
      invalid.push(`${where}.basis must be one of ${basisIds.join(", ")}`);
    }
    if (typeof e["quote"] !== "string") invalid.push(`${where}.quote must be a string`);
    if (typeof e["answer"] !== "string" || !answerIds.includes(e["answer"])) {
      invalid.push(`${where}.answer must be one of ${answerIds.join(", ")}`);
    }
    if (invalid.length === before) {
      items.push({
        id: e["id"] as number,
        basis: e["basis"] as string,
        quote: e["quote"] as string,
        answer: e["answer"] as string,
      });
    }
  });
  if (invalid.length > 0) throw new ReplyError(invalid.join("; "), { invalid });

  const expected = [...ids].sort((a, b) => a - b);
  const given = items.map((i) => i.id);
  const expectedSet = new Set(expected);
  const givenSet = new Set(given);
  const missing = expected.filter((id) => !givenSet.has(id));
  const unexpected = [...givenSet].filter((id) => !expectedSet.has(id)).sort((a, b) => a - b);
  const duplicate = [...givenSet].filter((id) => given.filter((g) => g === id).length > 1).sort((a, b) => a - b);
  const problems: string[] = [];
  if (missing.length) problems.push(`missing ids ${numbers(missing)}`);
  if (unexpected.length) problems.push(`unexpected ids ${numbers(unexpected)}`);
  if (duplicate.length) problems.push(`duplicate ids ${numbers(duplicate)}`);
  if (problems.length) {
    throw new ReplyError(`${problems.join("; ")}. Answer each of ${numbers(expected)} exactly once.`, {
      missing,
      unexpected,
      duplicate,
    });
  }
  return items;
}

function abortError(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException("The operation was aborted.", "AbortError");
}

interface Task {
  run: number;
  test: string;
  /** 1-based batch number within the run. */
  number: number;
  batches: number;
  prompt: string;
  ids: number[];
  label: string;
}

/** Run `work` over `tasks` with at most `limit` in flight; stop starting new ones after a failure or abort. */
export async function runPool<T, R>(
  tasks: readonly T[],
  limit: number,
  signal: AbortSignal | undefined,
  work: (task: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array<R>(tasks.length);
  const failures = new Map<number, unknown>();
  let next = 0;
  let stopped = false;

  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    if (signal) {
      onAbort = () => {
        stopped = true;
        reject(abortError(signal));
      };
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
  aborted.catch(() => undefined); // handled through the race below

  const worker = async (): Promise<void> => {
    while (!stopped && next < tasks.length) {
      if (signal?.aborted) {
        stopped = true;
        return;
      }
      const index = next++;
      try {
        results[index] = await (signal ? Promise.race([work(tasks[index] as T, index), aborted]) : work(tasks[index] as T, index));
      } catch (error) {
        failures.set(index, error);
        stopped = true;
        return;
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  } finally {
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  }
  if (signal?.aborted) throw abortError(signal);
  if (failures.size > 0) {
    const first = Math.min(...failures.keys());
    throw failures.get(first);
  }
  return results;
}

function randomSeed(): number {
  const buffer = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buffer);
  return buffer[0] as number;
}

/**
 * Ask every proposition `runs` times, shuffled, and aggregate into the schema 2
 * result object. The text is anonymised first (`hide` lists names to remove).
 * An error from `ask` or a ReplyError from a bad reply rejects the whole call;
 * there are no partial results, and the caller may retry.
 */
export async function scoreDocument(text: string, ask: Ask, opts: ScoreOptions = {}): Promise<ResultDict> {
  const runs = opts.runs ?? DEFAULT_RUNS;
  const batchSize = opts.batchSize ?? DEFAULT_BATCH_SIZE;
  const concurrency = opts.concurrency ?? DEFAULT_CONCURRENCY;
  const requested = opts.tests ?? Object.keys(data.tests);
  if (!Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS) {
    throw new Error(`runs must be between 1 and ${MAX_RUNS}, got ${runs}`);
  }
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > MAX_BATCH) {
    throw new Error(`batch size must be between 1 and ${MAX_BATCH}, got ${batchSize}`);
  }
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error(`concurrency must be at least 1, got ${concurrency}`);
  }
  for (const test of requested) {
    if (!Object.hasOwn(data.tests, test)) {
      throw new Error(`unknown test '${test}'; choose from ${Object.keys(data.tests).sort().join(", ")}`);
    }
  }
  if (text.trim() === "") throw new Error("the document is empty");
  const document = neutralizeDocument(anonymise(text, opts.hide ?? []));
  if (document.trim() === "") throw new Error("the document is empty after anonymising");
  const normalised = normalise(document);
  const ordered = Object.keys(data.tests).filter((t) => requested.includes(t));
  const seed = opts.seed ?? randomSeed();
  if (opts.signal?.aborted) throw abortError(opts.signal);

  // Build every prompt up front, in run then test then batch order.
  const tasks: Task[] = [];
  for (let run = 1; run <= runs; run++) {
    for (const test of ordered) {
      const spec = data.tests[test];
      if (spec === undefined) continue;
      const rng = makeRng(runSeed(seed, run, test));
      const lines = scaleLines(shuffle(answerIds, rng));
      const props = shuffle(
        spec.propositions.map((p): [number, string] => [p.id, p.text]),
        rng,
      );
      const batches = makeBatches(props, batchSize);
      batches.forEach((batch, i) => {
        tasks.push({
          run,
          test,
          number: i + 1,
          batches: batches.length,
          prompt: buildPrompt(document, spec.name, lines, batch),
          ids: batch.map(([id]) => id),
          label: `run ${run} of ${runs}, ${spec.name}: batch ${i + 1} of ${batches.length}`,
        });
      });
    }
  }

  let done = 0;
  const replies = await runPool(tasks, concurrency, opts.signal, async (task) => {
    const raw = await ask(task.prompt, task.ids, opts.signal);
    const items = validateReply(raw, task.ids);
    done += 1;
    opts.onProgress?.(done, tasks.length, task.label);
    return items;
  });

  // Collect by run and batch order, whatever order the replies arrived in.
  const outcomes = new Map<string, RunOutcome[]>(ordered.map((t) => [t, []]));
  const pending = new Map<string, { judgements: Map<number, Judgement>; quotes: Map<number, string>; unverified: number }>();
  tasks.forEach((task, index) => {
    const key = `${task.run}:${task.test}`;
    let acc = pending.get(key);
    if (acc === undefined) {
      acc = { judgements: new Map(), quotes: new Map(), unverified: 0 };
      pending.set(key, acc);
    }
    for (const item of replies[index] ?? []) {
      let basis = item.basis;
      if (basis !== "not_addressed") {
        if (quoteInText(item.quote, normalised)) {
          acc.quotes.set(item.id, item.quote.trim());
        } else {
          basis = "not_addressed";
          acc.unverified += 1;
        }
      }
      acc.judgements.set(item.id, { basis, answer: item.answer });
    }
    if (task.number === task.batches) {
      outcomes.get(task.test)?.push({
        judgements: acc.judgements,
        quotes: acc.quotes,
        unverified: acc.unverified,
        score: scoreAnswers(task.test, acc.judgements),
      });
    }
  });

  const results: Record<string, TestResult> = {};
  for (const test of ordered) results[test] = aggregate(test, outcomes.get(test) ?? []);
  return toResultDict({ source: opts.source ?? null, model: opts.modelLabel ?? null, runs, seed }, results);
}

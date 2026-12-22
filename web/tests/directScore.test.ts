import { describe, expect, it } from "vitest";
import golden from "../../fourfold/data/golden-direct.json";
import fixture from "./fixtures/direct_prompt_fixture.json";
import { data } from "../src/scoring/data";
import { aggregateDirectAxis } from "../src/scoring/direct";
import { scoreDirect } from "../src/scoring/directRun";
import { ProviderError } from "../src/providers/errors";
import type { Ask } from "../src/scoring/run";

const SHIFT: Record<string, number> = { economic: 5, authority: 17, cultural: 29 };

/** The scripted score of scripts/make_direct_prompt_fixture.py. */
function scoreFor(scale: string, pid: number): number | null {
  const shift = SHIFT[scale] as number;
  if ((pid + shift) % 6 === 0) return null;
  return (pid * 37 + shift) % 101;
}

function scaleOf(prompt: string): string {
  for (const [id, p] of Object.entries(data.direct.prompts)) if (prompt.includes(p.question)) return id;
  throw new Error("no scale in prompt");
}
const idsIn = (prompt: string): number[] => [...prompt.matchAll(/^\[(\d+)\] /gm)].map((m) => Number(m[1]));

interface Seen {
  scale: string;
  ids: number[];
  kind: string | undefined;
}

/** A fake ask that answers from `score(scale, id)` and records what it was asked. */
function fakeAsk(
  score: (scale: string, id: number) => number | null = scoreFor,
  opts: { delay?: (n: number) => number; before?: (n: number) => void } = {},
): { ask: Ask; seen: Seen[]; maxInFlight: () => number } {
  const seen: Seen[] = [];
  let inFlight = 0;
  let peak = 0;
  const ask: Ask = async (prompt, ids, _signal, kind) => {
    const n = seen.length;
    seen.push({ scale: scaleOf(prompt), ids: [...ids], kind });
    opts.before?.(n);
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    const wait = opts.delay?.(n) ?? 0;
    await new Promise((r) => setTimeout(r, wait));
    inFlight -= 1;
    const scale = scaleOf(prompt);
    return { scores: idsIn(prompt).map((id) => ({ id, score: score(scale, id) })) };
  };
  return { ask, seen, maxInFlight: () => peak };
}

const SENTENCE = (n: number) => `Sentence number ${n} has enough words to count as one passage.`;
const doc = (n: number) => Array.from({ length: n }, (_, i) => SENTENCE(i + 1)).join(" ");
const close = (got: number | null, want: number | null) => {
  if (want === null) expect(got).toBeNull();
  else expect(Math.abs((got ?? Number.NaN) - want)).toBeLessThanOrEqual(1e-9);
};

describe("scoreDirect against the Python run", () => {
  for (const [i, run] of fixture.runs.entries()) {
    it(`matches score_direct for fixture text ${i + 1}`, async () => {
      const { ask } = fakeAsk();
      const got = await scoreDirect(run.text, ask, { seed: run.seed, modelLabel: run.expected.model });
      const want = run.expected;
      expect(got.calls).toBe(want.calls);
      expect(got.passages).toBe(want.passages);
      expect(got.seed).toBe(want.seed);
      expect(got.batch_size).toBe(want.batch_size);
      expect(got.prompt_version).toBe(want.prompt_version);
      expect(got.model).toBe(want.model);
      expect(Object.keys(got.tests)).toEqual(Object.keys(want.tests));
      for (const [key, wantTest] of Object.entries(want.tests)) {
        const t = got.tests[key]!;
        expect(t.name).toBe(wantTest.name);
        expect(t.low_confidence).toBe(wantTest.low_confidence);
        expect(t.reasons).toEqual(wantTest.reasons);
        expect(Object.keys(t.axes)).toEqual(Object.keys(wantTest.axes));
        for (const [axis, wa] of Object.entries(wantTest.axes)) {
          const a = t.axes[axis]!;
          close(a.mean, wa.mean);
          close(a.passage_sd, wa.passage_sd);
          close(a.evidence_share, wa.evidence_share);
          expect(a.n_scored).toBe(wa.n_scored);
          expect(a.n_passages).toBe(wa.n_passages);
          expect(a.thin).toBe(wa.thin);
          expect(a.not_enough_evidence).toBe(wa.not_enough_evidence);
          expect(a.per_run.length).toBe(wa.per_run.length);
          if (wa.range === null) expect(a.range).toBeNull();
          else {
            close(a.range![0]!, wa.range[0]!);
            close(a.range![1]!, wa.range[1]!);
          }
        }
      }
    });
  }
});

describe("scoreDirect requests", () => {
  it("asks each needed scale once per passage, with ids 0 to n-1 and the scores kind", async () => {
    const { ask, seen } = fakeAsk();
    const block = await scoreDirect(doc(8), ask, { seed: 1 });
    expect(seen).toHaveLength(8 * 3);
    expect(block.calls).toBe(24);
    expect(seen.every((s) => s.kind === "scores" && s.ids.length === 1)).toBe(true);
    const economic = seen.filter((s) => s.scale === "economic").map((s) => s.ids[0]);
    expect(economic).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("asks the shared economic scale once for both tests", async () => {
    const { ask, seen } = fakeAsk();
    await scoreDirect(doc(5), ask, { tests: ["compass", "sapply"] });
    expect(seen.filter((s) => s.scale === "economic")).toHaveLength(5);
    expect(seen.filter((s) => s.scale === "authority")).toHaveLength(5);
    expect(seen.filter((s) => s.scale === "cultural")).toHaveLength(5);
  });

  it("asks only the scales a single test needs", async () => {
    const { ask, seen } = fakeAsk();
    const block = await scoreDirect(doc(5), ask, { tests: ["compass"] });
    expect(new Set(seen.map((s) => s.scale))).toEqual(new Set(["economic", "authority"]));
    expect(Object.keys(block.tests)).toEqual(["compass"]);
  });

  it("batches passages when the batch size is above one", async () => {
    const { ask, seen } = fakeAsk();
    const block = await scoreDirect(doc(10), ask, { tests: ["compass"], batchSize: 4 });
    expect(block.calls).toBe(6);
    expect(block.batch_size).toBe(4);
    expect(seen.map((s) => s.ids.length)).toEqual([4, 4, 2, 4, 4, 2]);
  });

  it("returns the same block whatever order the replies arrive in", async () => {
    const slow = fakeAsk(scoreFor, { delay: (n) => (n * 7) % 5 });
    const a = await scoreDirect(doc(12), slow.ask, { seed: 3, concurrency: 6 });
    const reverse = fakeAsk(scoreFor, { delay: (n) => 6 - ((n * 7) % 5) });
    const b = await scoreDirect(doc(12), reverse.ask, { seed: 3, concurrency: 1 });
    expect(b).toEqual(a);
  });

  it("never has more requests in flight than the concurrency", async () => {
    const f = fakeAsk(scoreFor, { delay: () => 2 });
    await scoreDirect(doc(10), f.ask, { concurrency: 3 });
    expect(f.maxInFlight()).toBe(3);
    const g = fakeAsk(scoreFor, { delay: () => 2 });
    await scoreDirect(doc(20), g.ask, {});
    expect(g.maxInFlight()).toBe(6);
  });

  it("reports progress in requests", async () => {
    const { ask } = fakeAsk();
    const seen: [number, number, string][] = [];
    await scoreDirect(doc(4), ask, { tests: ["compass"], onProgress: (d, t, l) => seen.push([d, t, l]) });
    expect(seen.map((s) => s[0])).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(seen.every((s) => s[1] === 8)).toBe(true);
    expect(seen[0]![2]).toContain("economic");
  });
});

describe("scoreDirect failures", () => {
  it("rejects an empty document and a document with no passages", async () => {
    const { ask, seen } = fakeAsk();
    await expect(scoreDirect("  \n ", ask)).rejects.toThrow("the document is empty");
    await expect(scoreDirect("Too short.", ask)).rejects.toThrow("no passages");
    expect(seen).toHaveLength(0);
  });

  it("rejects bad options before asking anything", async () => {
    const { ask, seen } = fakeAsk();
    await expect(scoreDirect(doc(3), ask, { tests: ["nope"] })).rejects.toThrow(/unknown test/);
    await expect(scoreDirect(doc(3), ask, { batchSize: 0 })).rejects.toThrow(/batch size/);
    await expect(scoreDirect(doc(3), ask, { batchSize: 51 })).rejects.toThrow(/batch size/);
    await expect(scoreDirect(doc(3), ask, { concurrency: 0 })).rejects.toThrow(/concurrency/);
    expect(seen).toHaveLength(0);
  });

  it("propagates a provider error and adds nothing", async () => {
    const boom = new ProviderError("rate_limited", "slow down");
    const f = fakeAsk(scoreFor, {
      before: (n) => {
        if (n === 4) throw boom;
      },
    });
    await expect(scoreDirect(doc(10), f.ask, { concurrency: 1 })).rejects.toBe(boom);
    expect(f.seen.length).toBeLessThan(30);
  });

  it("rejects on abort and stops asking", async () => {
    const controller = new AbortController();
    const f = fakeAsk(scoreFor, {
      delay: () => 3,
      before: (n) => {
        if (n === 3) controller.abort();
      },
    });
    await expect(scoreDirect(doc(40), f.ask, { signal: controller.signal, concurrency: 2 })).rejects.toBeDefined();
    expect(f.seen.length).toBeLessThan(40);
  });

  it("rejects at once when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const f = fakeAsk();
    await expect(scoreDirect(doc(3), f.ask, { signal: controller.signal })).rejects.toBeDefined();
    expect(f.seen).toHaveLength(0);
  });

  it("passes a reply error from ask up unchanged", async () => {
    const ask: Ask = async () => ({ scores: [{ id: 0, score: 101 }] });
    await expect(scoreDirect(doc(2), ask)).rejects.toThrow(/score must be a number from 0 to 100/);
  });
});

describe("scoreDirect edge cases", () => {
  it("scores a single passage with the whole scale as its range", async () => {
    const { ask } = fakeAsk(() => 80);
    const block = await scoreDirect(SENTENCE(1), ask, { tests: ["compass"] });
    const a = block.tests["compass"]!.axes["economic"]!;
    expect(block.passages).toBe(1);
    close(a.mean, 6);
    expect(a.range).toEqual([-10, 10]);
    expect(a.passage_sd).toBeNull();
    expect(a.thin).toBe(true);
    expect(block.tests["compass"]!.low_confidence).toBe(true);
  });

  it("marks an axis the model scored on no passage as not enough evidence", async () => {
    const { ask } = fakeAsk((scale) => (scale === "authority" ? null : 60));
    const block = await scoreDirect(doc(25), ask, { tests: ["compass"] });
    const t = block.tests["compass"]!;
    expect(t.axes["social"]!.mean).toBeNull();
    expect(t.axes["social"]!.range).toBeNull();
    expect(t.axes["social"]!.not_enough_evidence).toBe(true);
    expect(t.axes["economic"]!.mean).not.toBeNull();
    expect(t.reasons).toEqual([
      "Political Compass, social axis: not enough evidence. The model scored none of the 25 passages on this axis, so it has no score.",
    ]);
    expect(block.samples.every((s) => s.prompt !== "authority")).toBe(true);
  });

  it("counts null scores as passages left out", async () => {
    const { ask } = fakeAsk((_s, id) => (id % 2 === 0 ? null : 70));
    const block = await scoreDirect(doc(30), ask, { tests: ["compass"] });
    const a = block.tests["compass"]!.axes["economic"]!;
    expect(a.n_scored).toBe(15);
    expect(a.n_passages).toBe(30);
    expect(a.evidence_share).toBeCloseTo(0.5, 12);
    expect(a.thin).toBe(true);
  });

  it("words a half percent like Python does (round half to even)", async () => {
    const { ask } = fakeAsk((_s, id) => (id === 0 ? 60 : null));
    const block = await scoreDirect(doc(8), ask, { tests: ["compass"] });
    expect(block.tests["compass"]!.reasons[0]).toContain("Only 1 of 8 passages (12%)");
  });

  it("applies the sign of each axis", async () => {
    const { ask } = fakeAsk(() => 90);
    const block = await scoreDirect(doc(25), ask, { tests: ["sapply"] });
    const axes = block.tests["sapply"]!.axes;
    close(axes["economic"]!.mean, 8);
    close(axes["progressive"]!.mean, -8);
  });
});

describe("scoreDirect samples", () => {
  it("keeps the extremes on each side plus seeded random passages, in text order", async () => {
    const { ask } = fakeAsk((_s, id) => (id * 3) % 100);
    const block = await scoreDirect(doc(40), ask, { tests: ["compass"], seed: 11 });
    const economic = block.samples.filter((s) => s.prompt === "economic");
    expect(economic).toHaveLength(data.direct.samples.extreme * 2 + data.direct.samples.random);
    expect(economic.map((s) => s.id)).toEqual([...economic.map((s) => s.id)].sort((a, b) => a - b));
    const ids = new Set(economic.map((s) => s.id));
    const ranked = Array.from({ length: 40 }, (_, i) => i).sort((a, b) => ((a * 3) % 100) - ((b * 3) % 100) || a - b);
    for (const id of [...ranked.slice(0, 3), ...ranked.slice(-3)]) expect(ids.has(id)).toBe(true);
    for (const s of economic) {
      expect(s.text).toBe(SENTENCE(s.id + 1));
      expect(s.score).toBe((s.id * 3) % 100);
    }
  });

  it("repeats for the same seed and differs for another", async () => {
    const run = async (seed: number) =>
      (await scoreDirect(doc(40), fakeAsk((_s, id) => (id * 3) % 100).ask, { tests: ["compass"], seed })).samples.map((s) => s.id);
    expect(await run(5)).toEqual(await run(5));
    expect(await run(5)).not.toEqual(await run(6));
  });

  it("keeps every scored passage when there are few", async () => {
    const block = await scoreDirect(doc(6), fakeAsk(() => 40).ask, { tests: ["compass"] });
    expect(block.samples.filter((s) => s.prompt === "economic")).toHaveLength(6);
  });

  it("records a random seed when none is given", async () => {
    const block = await scoreDirect(doc(3), fakeAsk().ask, { tests: ["compass"] });
    expect(Number.isInteger(block.seed)).toBe(true);
    expect(block.model).toBeNull();
  });
});

describe("scoreDirect against the golden aggregate cases", () => {
  const cases = (golden as unknown as { aggregate: { name: string; sign: number; scores: (number | null)[] }[] }).aggregate;
  for (const c of cases.filter((c) => c.scores.length > 0 && (c.sign === 1 || c.sign === -1))) {
    it(`gives the aggregate of: ${c.name}`, async () => {
      // sign 1 is the compass economic axis, sign -1 the sapply progressive axis.
      const [test, axis, scale] = c.sign === 1 ? ["compass", "economic", "economic"] : ["sapply", "progressive", "cultural"];
      const { ask } = fakeAsk((s, id) => (s === scale ? (c.scores[id] ?? null) : 50));
      const block = await scoreDirect(doc(c.scores.length), ask, { tests: [test!] });
      const got = block.tests[test!]!.axes[axis!]!;
      const want = aggregateDirectAxis(c.scores, c.sign);
      expect(got).toEqual(want);
    });
  }
});

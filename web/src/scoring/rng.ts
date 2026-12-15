// A small seeded PRNG for the per-run shuffles: xmur3 hashes a string seed to
// 32 bits, mulberry32 turns that into a float stream.
//
// This cannot match Python's random.Random(seed): the Python and web scorers
// shuffle in different orders for the same seed, so prompts and per-run scores
// are comparable in distribution but not run for run. The same seed in the web
// scorer does reproduce the same prompts in the web scorer.

function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A function returning floats in [0, 1), fixed by the seed string. */
export function makeRng(seed: string): () => number {
  return mulberry32(xmur3(seed)());
}

/** The seed string for one run of one test. */
export function runSeed(seed: number, run: number, test: string): string {
  return `fourfold:${seed}:${run}:${test}`;
}

/** Fisher-Yates shuffle returning a new array; the input is left untouched. */
export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}

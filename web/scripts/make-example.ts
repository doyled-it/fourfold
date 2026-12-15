// Make web/public/example.json: a result file for the page's "See an example"
// button. No model is called. A fixed paragraph is scored with a deterministic
// fake answerer, so the file is reproducible and its source says it is demo
// data. Run with `npm run example` from web/.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { data } from "../src/scoring/data";
import { scoreDocument, type Ask } from "../src/scoring/run";
import { summarize } from "../src/ui/summary";

const SOURCE = "Demo data, not a model run";

// Original text written for this demo in the style of a nineteenth-century pamphlet.
const SENTENCES = [
  "The railways were built by the labour of the many and they belong to the public that rides them.",
  "No honest person can defend a wage that leaves a family hungry while the mill owner dines well.",
  "Let the great estates be taxed until idle land is put to use by those who will work it.",
  "A shop that is owned by its own workers will treat its customers better than any distant company.",
  "We ask for a fair price for bread, and for coal that is not held back to raise its cost.",
  "The poor man should not have to beg a physician for relief from a sickness he did not choose.",
  "Trade between nations is a good thing when it enriches the village as well as the port.",
  "Schools should be open to every child whatever the purse of the father.",
  "Public money ought to pay for the roads, the lamps and the wells on which every household depends.",
  "A free press must be allowed to print what it will, even when the magistrate dislikes it.",
  "Every citizen should be free to worship, or not worship, as conscience directs.",
  "We would not give a clerk the right to open the letters of a neighbour without cause.",
];
const TEXT = `${SENTENCES.slice(0, 6).join(" ")}\n\n${SENTENCES.slice(6).join(" ")}`;

/** A deterministic number in [0, 1) from a string. */
function unit(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const ch of parts.join("|")) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

const calls = new Map<string, number>();

function testOf(prompt: string): string {
  for (const [key, spec] of Object.entries(data.tests)) {
    if (prompt.includes(`Questionnaire: ${spec.name}`)) return key;
  }
  throw new Error("unknown questionnaire in the prompt");
}

const fakeAsk: Ask = async (prompt, ids) => {
  const test = testOf(prompt);
  const spec = data.tests[test];
  if (!spec) throw new Error("no spec");
  const answers = ids.map((id) => {
    const w = spec.propositions[id]?.weights ?? {};
    const econ = w["economic"] ?? 0;
    const social = w["social"] ?? 0;
    const prog = w["progressive"] ?? 0;
    const run = (calls.get(`${test}:${id}`) ?? 0) + 1;
    calls.set(`${test}:${id}`, run);

    let eligible: boolean;
    if (test === "sapply" && prog !== 0) eligible = false; // the demo says nothing about this axis
    else if (econ !== 0) eligible = unit(test, id, "e") < 0.62;
    else eligible = unit(test, id, "s") < (test === "compass" ? 0.3 : 0.6);
    if (eligible && unit(test, id, run, "drop") < 0.12) eligible = false;

    const signal = -econ + 0.6 * social;
    let positive = signal === 0 ? unit(test, id, "sign") < 0.5 : signal > 0;
    if (unit(test, id, run, "flip") < 0.15) positive = !positive;
    const strong = unit(test, id, run, "strong") < 0.35;
    const answer = positive ? (strong ? "strongly_agree" : "agree") : strong ? "strongly_disagree" : "disagree";

    if (!eligible) return { id, basis: "not_addressed", quote: "", answer: unit(test, id, run, "guess") < 0.5 ? "agree" : "disagree" };
    const basis = unit(test, id, "basis") < 0.65 ? "stated" : "implied";
    const quote =
      unit(test, id, run, "bad") < 0.06
        ? "a sentence the text does not contain"
        : (SENTENCES[Math.floor(unit(test, id, "quote") * SENTENCES.length)] ?? "");
    return { id, basis, quote, answer };
  });
  return { answers };
};

const result = await scoreDocument(TEXT, fakeAsk, {
  runs: 3,
  seed: 20261214,
  source: SOURCE,
  modelLabel: "no model (demo)",
  concurrency: 1,
  batchSize: 12,
});

const out = resolve(process.cwd(), "public/example.json");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
for (const [key, test] of Object.entries(result.tests)) console.log(`${key}: ${summarize(test)}`);
for (const [key, test] of Object.entries(result.tests)) {
  for (const [axis, a] of Object.entries(test.axes)) {
    console.log(`  ${key}.${axis}: share ${a.evidence_share.toFixed(2)} thin=${a.thin} null=${a.not_enough_evidence}`);
  }
  console.log(`  ${key} unverified quotes: ${test.quotes_unverified}`);
}
console.log(`wrote ${out}`);

import { parseHTML } from "linkedom";
import { data, testKeys } from "../../src/scoring/data";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError } from "../../src/providers/errors";
import { createKeyStore, KEY_STORAGE_KEY } from "../../src/providers/storage";
import type { ResultDict } from "../../src/scoring/aggregate";
import { directRequestCount } from "../../src/scoring/directRun";
import type { DirectBlock } from "../../src/scoring/direct";
import { createApp, type Deps } from "../../src/ui/app";
import { DIRECT_COUNT_DEBOUNCE_MS } from "../../src/ui/state";
import { axis, compass, KEY } from "./fixtures";

const OPENAI_KEY = "sk-proj-FAKEOPENAIKEY0123456789";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const sample: ResultDict = {
  schema: 2,
  source: null,
  model: "anthropic / claude-sonnet-5-5",
  runs: 3,
  seed: 1,
  tests: { compass: compass({ economic: axis(), social: axis() }) },
};

const INDEX = JSON.stringify({
  examples: [
    { id: "sample", group: "classic", title: "Sample", author: "A", outlet: "O", date: "1859", link: "https://example.org/s", license: "public-domain", expected: null, why: "t", model: "m", scored_on: "2026-12-23", file: "sample.json", quadrant: { economic: 1, social: 1 } },
  ],
});

/** Open the gallery and pick its only entry, as a visitor would. */
async function showExample(): Promise<void> {
  const details = q<HTMLElement>("details.gallery-disclosure");
  details.setAttribute("open", "");
  details.dispatchEvent(ev("toggle"));
  await flush();
  q<HTMLButtonElement>(".gallery-pick").click();
  await flush();
}

const fakeBlock = {
  model: "anthropic / claude-sonnet-5-5",
  prompt_version: 1,
  batch_size: 1,
  calls: 3,
  seed: 1,
  passages: 1,
  tests: {},
  samples: [],
} as unknown as DirectBlock;

let ev: (type: string) => Event;
let storage: Storage;
let calls: { createAsk: unknown[]; score: unknown[]; direct: { ask: unknown; opts: Record<string, unknown> }[] };

function setup(over: Partial<Deps> = {}) {
  const { document, window } = parseHTML('<!doctype html><html><body><main id="app"></main></body></html>');
  ev = (type) => new (window as unknown as { Event: typeof Event }).Event(type);
  (globalThis as unknown as { document: Document }).document = document as unknown as Document;
  storage = memoryStorage();
  calls = { createAsk: [], score: [], direct: [] };
  const deps: Deps = {
    store: createKeyStore(storage),
    extractFile: vi.fn(),
    extractUrl: vi.fn(),
    scoreDocument: (async (_text, _ask, opts) => {
      calls.score.push(opts);
      opts?.onProgress?.(1, 2, "run 1 of 3");
      return sample;
    }) as Deps["scoreDocument"],
    scoreDirect: (async (_text, ask, opts) => {
      calls.direct.push({ ask, opts: (opts ?? {}) as Record<string, unknown> });
      opts?.onProgress?.(1, 3, "economic");
      return fakeBlock;
    }) as Deps["scoreDirect"],
    createAsk: ((o: unknown) => {
      calls.createAsk.push(o);
      return async () => ({});
    }) as unknown as Deps["createAsk"],
    checkKey: async () => ({ ok: true }),
    fetchText: async (path) => (path === "examples/index.json" ? INDEX : JSON.stringify(sample)),
    saveFile: vi.fn(),
    ...over,
  };
  const app = createApp(document.getElementById("app") as unknown as HTMLElement, deps);
  return { app, document, deps };
}

const q = <T extends Element>(sel: string): T => document.querySelector(sel) as unknown as T;
const button = (text: string): HTMLButtonElement =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as unknown as HTMLButtonElement;
function typeKey(value: string) {
  const input = q<HTMLInputElement>("#api-key");
  input.value = value;
  input.dispatchEvent(ev("input"));
}
function pageTextWithoutKeyInput(): string {
  const copy = document.body.cloneNode(true) as unknown as HTMLElement;
  copy.querySelectorAll("input[type=password]").forEach((n) => n.remove());
  return copy.outerHTML;
}

beforeEach(() => setup());

describe("key input", () => {
  it("is a password field that password managers leave alone", () => {
    const input = q<HTMLInputElement>("#api-key");
    expect(input.getAttribute("type")).toBe("password");
    expect(input.getAttribute("autocomplete")).toBe("off");
    expect(input.getAttribute("spellcheck")).toBe("false");
    expect(input.hasAttribute("name")).toBe(false);
  });
  it("detects the provider and names it in the privacy line", () => {
    typeKey(KEY);
    expect(q(".detected").textContent).toBe("Detected: Anthropic");
    expect(q(".privacy").textContent).toContain("Your key stays in this browser and is sent only to Anthropic.");
  });
  it("has one provider row: a labelled select and a single detection line, no chip", () => {
    expect(document.querySelectorAll(".chip").length).toBe(0);
    expect(document.querySelectorAll("label[for=provider]").length).toBe(1);
    const options = [...document.querySelectorAll("#provider option")].map((o) => o.textContent);
    expect(options).toEqual(["Detect from the key", "Anthropic", "OpenRouter", "Google Gemini", "OpenAI"]);
    expect(q(".detected").textContent).toBe("");
  });
  it("tells the visitor when a key is not recognised", () => {
    typeKey("not-a-known-key-shape");
    expect(q(".detected").textContent).toMatch(/not recognised/i);
  });
  it("keeps the old privacy assertion", () => {
    typeKey(KEY);
    expect(q(".privacy").textContent).toContain("Your key stays in this browser and is sent only to Anthropic.");
  });
});

describe("score button", () => {
  it("is disabled with a visible reason until there is a document and a key", () => {
    const score = button("Score");
    expect(score.hasAttribute("disabled")).toBe(true);
    expect(q("#score-reason").textContent).toMatch(/document/i);
    const { app } = setup();
    app.setText("A short text about nothing in particular.");
    expect(q("#score-reason").textContent).toMatch(/key/i);
    typeKey(KEY);
    expect(button("Score").hasAttribute("disabled")).toBe(false);
    expect(q("#score-reason").hasAttribute("hidden")).toBe(true);
  });
  it("warns when the text is over the model limit", () => {
    const { app } = setup();
    typeKey(KEY);
    app.setText("x".repeat(500_000));
    expect(q(".notice").textContent).toMatch(/over the limit/);
    expect(button("Score").hasAttribute("disabled")).toBe(true);
  });
  it("shows no estimate until there is a document", () => {
    expect(q(".estimate").textContent).toBe("");
    expect(q(".estimate").hasAttribute("hidden")).toBe(true);
    expect(document.body.textContent).not.toMatch(/roughly 0 input tokens/);
  });
  it("shows the estimate with the credits note once there is a document", () => {
    const { app } = setup();
    app.setText("A short text about nothing in particular.");
    expect(q(".estimate").hasAttribute("hidden")).toBe(false);
    expect(q(".estimate").textContent).toMatch(/requests/);
    expect(q(".estimate").textContent).not.toMatch(/calls/);
    expect(q(".estimate").textContent).toContain("your own API credits");
    expect(q(".estimate").textContent).not.toMatch(/roughly 0 input tokens/);
  });
});

describe("results placement", () => {
  const proto = () => (document.createElement("div") as unknown as { constructor: { prototype: Record<string, unknown> } }).constructor.prototype;
  afterEach(() => {
    delete (globalThis as { matchMedia?: unknown }).matchMedia;
  });
  it("puts the results first on narrow screens only once a result exists", async () => {
    expect(q(".layout").className).not.toContain("has-result");
    await showExample();
    expect(q(".layout").className).toContain("has-result");
  });
  it("scrolls the results heading into view, smoothly unless reduced motion is asked for", async () => {
    const seen: unknown[] = [];
    proto().scrollIntoView = (o: unknown) => seen.push(o);
    (globalThis as { matchMedia?: unknown }).matchMedia = (q: string) => ({ matches: false, media: q });
    await showExample();
    expect(seen).toEqual([{ behavior: "smooth", block: "start" }]);
    (globalThis as { matchMedia?: unknown }).matchMedia = (q: string) => ({ matches: q.includes("reduce"), media: q });
    await showExample();
    expect(seen[1]).toEqual({ behavior: "auto", block: "start" });
    delete proto().scrollIntoView;
  });
});

describe("loading a file that parses but cannot render", () => {
  it("shows the load error instead of a half rendered page when the example fails to render", async () => {
    const bad = { ...sample, tests: { compass: { ...compass({ economic: axis() }), propositions: [{}] } } };
    setup({ fetchText: async (p) => (p === "examples/index.json" ? INDEX : JSON.stringify(bad)) });
    await showExample();
    expect(q(".gallery-panel .error").textContent).toMatch(/not a fourfold result|malformed/i);
    expect(document.querySelectorAll(".results").length).toBe(0);
  });
  it("catches a render failure after validation passes and says so", async () => {
    const { app } = setup({ fetchText: async (p) => (p === "examples/index.json" ? INDEX : JSON.stringify(sample)) });
    // Break rendering for this one call by making the heading lookup throw.
    const real = document.getElementById.bind(document);
    (document as unknown as { getElementById: unknown }).getElementById = (id: string) => {
      if (id === "results-heading") throw new Error("boom");
      return real(id);
    };
    await showExample();
    (document as unknown as { getElementById: unknown }).getElementById = real;
    expect(q(".gallery-panel .error").textContent).toMatch(/could not be shown/i);
    expect(app).toBeTruthy();
  });
  it("catches a failure while reading a result file", async () => {
    setup();
    const input = q<HTMLInputElement>("#result-file");
    Object.defineProperty(input, "files", { value: [{ text: async () => { throw new Error("read failed"); } }] });
    input.dispatchEvent(ev("change"));
    await flush();
    expect(q(".col-results .error").textContent).toMatch(/could not be (read|shown)/i);
  });
});

describe("a run", () => {
  it("scores with the provider, model label, hide list and no key in the options", async () => {
    const { app } = setup();
    app.setText("A short text about nothing in particular.");
    typeKey(KEY);
    const hide = q<HTMLInputElement>("#hide");
    hide.value = "Jane Smith, Smith ";
    hide.dispatchEvent(ev("input"));
    button("Score").click();
    await flush();
    const opts = calls.score[0] as Record<string, unknown>;
    expect(opts["modelLabel"]).toBe("anthropic / claude-sonnet-5-5");
    expect(opts["hide"]).toEqual(["Jane Smith", "Smith"]);
    expect(opts["runs"]).toBe(3);
    expect(opts["batchSize"]).toBe(12);
    expect(opts["concurrency"]).toBe(3);
    expect(JSON.stringify(opts)).not.toContain(KEY);
    expect(q("#results-heading").textContent).toBe("Results");
    expect(q("table.axes")).toBeTruthy();
  });
  it("shows a plain message, a Retry button and never the key when the provider fails", async () => {
    const { app } = setup({
      scoreDocument: (async () => {
        throw new ProviderError("server", `upstream said ${KEY} is bad`);
      }) as Deps["scoreDocument"],
    });
    app.setText("A short text about nothing in particular.");
    typeKey(KEY);
    button("Score").click();
    await flush();
    expect(q(".failure").textContent).toContain("The provider had an error");
    expect(button("Retry")).toBeTruthy();
    expect(pageTextWithoutKeyInput()).not.toContain(KEY);
    expect(pageTextWithoutKeyInput()).not.toContain("FAKEKEY0123");
  });
  it("cancel aborts and says nothing was kept", async () => {
    let seen: AbortSignal | undefined;
    const { app } = setup({
      scoreDocument: ((_t: string, _a: unknown, opts: { signal?: AbortSignal }) => {
        seen = opts.signal;
        return new Promise((_res, rej) => opts.signal?.addEventListener("abort", () => rej(opts.signal?.reason)));
      }) as unknown as Deps["scoreDocument"],
    });
    app.setText("A short text about nothing in particular.");
    typeKey(KEY);
    button("Score").click();
    await flush();
    expect(q("progress").getAttribute("role")).toBe("progressbar");
    button("Cancel").click();
    await flush();
    expect(seen?.aborted).toBe(true);
    expect(document.body.textContent).toContain("Cancelled. Nothing was kept.");
  });
});

describe("remember and forget", () => {
  it("stores the key only when the box is ticked, and forgets everything", () => {
    typeKey(KEY);
    expect(storage.getItem(KEY_STORAGE_KEY)).toBeNull();
    const box = q<HTMLInputElement>("#remember");
    box.checked = true;
    box.dispatchEvent(ev("change"));
    expect(storage.getItem(KEY_STORAGE_KEY)).toContain(KEY);
    button("Forget my key").click();
    expect(storage.getItem(KEY_STORAGE_KEY)).toBeNull();
    expect(q<HTMLInputElement>("#api-key").value).toBe("");
    expect(q<HTMLInputElement>("#remember").checked).toBe(false);
  });
  it("brings a remembered key back into the input", () => {
    storage.setItem(KEY_STORAGE_KEY, JSON.stringify({ provider: "anthropic", key: KEY }));
    const { document: doc } = setup({ store: createKeyStore(storage) });
    expect((doc.querySelector("#api-key") as unknown as HTMLInputElement).value).toBe(KEY);
    expect((doc.querySelector("#remember") as unknown as HTMLInputElement).checked).toBe(true);
  });
});

describe("relay", () => {
  it("is hidden until OpenAI's direct call fails, then needs a click, then resets on forget", async () => {
    setup({
      checkKey: async () => ({ ok: false, kind: "network", message: "x", suggestRelay: true }),
    });
    typeKey(OPENAI_KEY);
    expect(q(".relay").hasAttribute("hidden")).toBe(true);
    button("Check key").click();
    await flush();
    const card = q(".relay");
    expect(card.hasAttribute("hidden")).toBe(false);
    expect(card.textContent).toContain(
      "Relay mode sends your key through fourfold's server to OpenAI so the request can work. The server does not store or log it.",
    );
    button("Use relay for this session").click();
    expect(q(".relay").textContent).toContain("Relay mode is on");
    button("Forget my key").click();
    expect(q(".relay").hasAttribute("hidden")).toBe(true);
  });
  it("passes relay: true to createAsk only after the click", async () => {
    const { app } = setup({
      checkKey: async () => ({ ok: false, kind: "network", message: "x", suggestRelay: true }),
    });
    app.setText("A short text about nothing in particular.");
    typeKey(OPENAI_KEY);
    button("Score").click();
    await flush();
    expect((calls.createAsk[0] as { relay: boolean }).relay).toBe(false);
    button("Check key").click();
    await flush();
    button("Use relay for this session").click();
    button("Score").click();
    await flush();
    expect((calls.createAsk[1] as { relay: boolean }).relay).toBe(true);
  });
  it("is not offered for other providers", () => {
    typeKey(KEY);
    expect(q(".relay").hasAttribute("hidden")).toBe(true);
  });
});

describe("example and result files", () => {
  it("loads the example and shows the results", async () => {
    await showExample();
    expect(q("#results-heading")).toBeTruthy();
    expect(q('[role="tabpanel"] h3').textContent).toBe("Political Compass");
  });
  it("rejects a result file with an unknown schema", async () => {
    const input = q<HTMLInputElement>("#result-file");
    const file = { text: async () => JSON.stringify({ schema: 9 }) } as unknown as File;
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    input.dispatchEvent(ev("change"));
    await flush();
    expect(document.body.textContent).toContain("This file uses result schema 9. This page reads schema 2 and 3.");
  });
  it("downloads the schema 2 object as fourfold-result.json", async () => {
    const saveFile = vi.fn();
    setup({ saveFile });
    await showExample();
    button("Download result").click();
    expect(saveFile).toHaveBeenCalledOnce();
    expect(saveFile.mock.calls[0]?.[0]).toBe("fourfold-result.json");
    expect(JSON.parse(saveFile.mock.calls[0]?.[1] as string).schema).toBe(2);
  });
});

describe("add to comparison", () => {
  it("adds the shown result to the store under the document name and announces it", async () => {
    const { createCompareStore } = await import("../../src/ui/compareStore");
    const compareStore = createCompareStore();
    setup({ compare: compareStore, fetchText: async (p) => (p === "examples/index.json" ? INDEX : JSON.stringify({ ...sample, source: "essay.txt" })) });
    await showExample();
    button("Add to comparison").click();
    expect(compareStore.sets().map((s) => s.name)).toEqual(["essay.txt"]);
    expect(q(".compare-note").textContent).toMatch(/Added to the comparison as essay\.txt/);
    button("Add to comparison").click();
    expect(compareStore.sets().map((s) => s.name)).toEqual(["essay.txt", "essay.txt (2)"]);
  });
  it("re-enables the button when a set is removed in Compare, and does not leak listeners across redraws", async () => {
    const { createCompareStore } = await import("../../src/ui/compareStore");
    const real = createCompareStore();
    let live = 0;
    const compareStore = { ...real, subscribe: (l: () => void) => { live++; const off = real.subscribe(l); let done = false; return () => { if (!done) { done = true; live--; } off(); }; } };
    setup({ compare: compareStore, fetchText: async (p) => (p === "examples/index.json" ? INDEX : JSON.stringify(sample)) });
    await showExample();
    for (let i = 0; i < 8; i++) real.add(`Set ${i}`, sample as never);
    expect(button("Add to comparison").hasAttribute("disabled")).toBe(true);
    expect(q(".compare-note").textContent).toMatch(/full/i);
    real.remove(real.sets()[0]!.id);
    expect(button("Add to comparison").hasAttribute("disabled")).toBe(false);
    expect(q(".compare-note").textContent).toBe("");
    for (let i = 0; i < 3; i++) q<HTMLButtonElement>(".tab").click();
    expect(live).toBe(1);
  });
  it("names a loaded result file after the file", async () => {
    const { createCompareStore } = await import("../../src/ui/compareStore");
    const compareStore = createCompareStore();
    setup({ compare: compareStore });
    const input = q<HTMLInputElement>("#result-file");
    const file = { name: "gpt run.json", text: async () => JSON.stringify(sample) } as unknown as File;
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    input.dispatchEvent(ev("change"));
    await flush();
    button("Add to comparison").click();
    expect(compareStore.sets().map((s) => s.name)).toEqual(["gpt run"]);
  });
  it("offers no button when there is no store", async () => {
    setup();
    await showExample();
    expect(button("Add to comparison")).toBeUndefined();
  });
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const settle = () => sleep(DIRECT_COUNT_DEBOUNCE_MS + 60);
const SENTENCES = Array.from({ length: 12 }, (_, i) => `Sentence number ${i} says that taxes and borders and schools matter to everyone.`).join(" ");
const LONG = Array.from({ length: 400 }, (_, i) => `Sentence number ${i} says that taxes and borders and schools matter to everyone.`).join(" ");
const box = () => q<HTMLInputElement>("#direct");
const directNote = () => q(".direct-cost").textContent ?? "";

describe("direct placement opt-in", () => {
  it("is an unchecked checkbox with its description, never remembered", () => {
    expect(box().checked).toBe(false);
    expect(q("label[for=direct]").textContent).toBe("Also place with direct placement");
    expect(q(".direct-sub").textContent).toMatch(/rates each sentence of your text on its own/);
    expect(box().getAttribute("aria-describedby")).toContain("direct-cost");
  });
  it("is disabled with a reason when no text is loaded", () => {
    expect(box().disabled).toBe(true);
    expect(directNote()).toMatch(/Add a text in step 1/);
  });
  it("shows the request count from the text, as passages x scales, with no dollar figure", async () => {
    const { app } = setup();
    typeKey(KEY);
    app.setText(SENTENCES);
    await settle();
    const c = directRequestCount(SENTENCES);
    expect(box().disabled).toBe(false);
    expect(directNote()).toContain(`About ${c.requests.toLocaleString("en-US")} extra requests for this text (${c.passages} passages x ${c.scales} scales)`);
    expect(directNote()).toContain("billed to your key by your provider");
    expect(document.body.textContent).not.toMatch(/\$\d/);
    expect(q(".direct-warn").hasAttribute("hidden")).toBe(true);
  });
  it("recomputes when the text changes", async () => {
    const { app } = setup();
    app.setText(SENTENCES);
    await settle();
    const first = directNote();
    app.setText(LONG);
    await settle();
    expect(directNote()).not.toBe(first);
  });
  it("shows the stronger note above 500 requests", async () => {
    const { app } = setup();
    app.setText(LONG);
    await settle();
    expect(q(".direct-warn").hasAttribute("hidden")).toBe(true);
    box().checked = true;
    box().dispatchEvent(ev("change"));
    expect(directRequestCount(LONG).requests).toBeGreaterThan(500);
    expect(q(".direct-warn").hasAttribute("hidden")).toBe(false);
    expect(q(".direct-warn").textContent).toContain("A lot of requests");
    expect(q(".direct-warn").textContent).toMatch(/rate limit/);
  });
  it("is disabled with a reason in relay mode and unchecks itself", async () => {
    const { app } = setup({ checkKey: async () => ({ ok: false, kind: "network", message: "x", suggestRelay: true }) });
    app.setText(SENTENCES);
    typeKey(OPENAI_KEY);
    await settle();
    box().checked = true;
    box().dispatchEvent(ev("change"));
    expect(app.state.direct).toBe(true);
    button("Check key").click();
    await flush();
    button("Use relay for this session").click();
    expect(box().disabled).toBe(true);
    expect(box().checked).toBe(false);
    expect(app.state.direct).toBe(false);
    expect(directNote()).toMatch(/relay/i);
  });
  it("renames calls to requests in the estimate", async () => {
    const { app } = setup();
    app.setText(SENTENCES);
    await settle();
    expect(q(".estimate").textContent).toMatch(/Questionnaire: about \d+ requests/);
  });
});

describe("a run with direct placement", () => {
  async function ready(text = SENTENCES, over: Partial<Deps> = {}) {
    const s = setup(over);
    s.app.setText(text);
    typeKey(KEY);
    await settle();
    return s;
  }
  function tick() {
    box().checked = true;
    box().dispatchEvent(ev("change"));
  }
  it("with the box off makes no direct requests and writes schema 2", async () => {
    const saveFile = vi.fn();
    await ready(SENTENCES, { saveFile });
    button("Score").click();
    await flush();
    expect(calls.direct.length).toBe(0);
    button("Download result")?.click();
    expect(JSON.parse((saveFile.mock.calls[0] as [string, string])[1]).schema).toBe(2);
  });
  it("with the box on runs both stages on one ask and writes schema 3", async () => {
    const saveFile = vi.fn();
    const { app } = await ready(SENTENCES, { saveFile });
    tick();
    button("Score").click();
    await flush();
    expect(calls.createAsk.length).toBe(1);
    expect(calls.direct.length).toBe(1);
    expect(calls.direct[0]!.opts["hide"]).toEqual([]);
    expect(app.state.result?.methods?.direct).toBe(fakeBlock);
    button("Download result")?.click();
    expect(JSON.parse((saveFile.mock.calls[0] as [string, string])[1]).schema).toBe(3);
  });
  it("shows one shared progress line in requests across both stages", async () => {
    const labels: string[] = [];
    const { app } = await ready(SENTENCES, {
      scoreDocument: (async (_t: string, _a: unknown, opts: { onProgress?: (d: number, t: number, l: string) => void }) => {
        opts.onProgress?.(2, 10, "run 1 of 3");
        labels.push(q("#progress-label").textContent ?? "");
        opts.onProgress?.(10, 10, "run 3 of 3");
        return sample;
      }) as unknown as Deps["scoreDocument"],
      scoreDirect: (async (_t: string, _a: unknown, opts: { onProgress?: (d: number, t: number, l: string) => void }) => {
        opts.onProgress?.(4, 36, "economic");
        labels.push(q("#progress-label").textContent ?? "");
        return fakeBlock;
      }) as unknown as Deps["scoreDirect"],
    });
    tick();
    const d = directRequestCount(SENTENCES).requests;
    button("Score").click();
    await flush();
    expect(labels[0]).toBe(`Scoring 2 of ${10 + d} requests`);
    expect(labels[1]).toBe(`Scoring ${10 + 4} of ${10 + 36} requests`);
    expect(app.state.result).not.toBeNull();
  });
  it("counts both stages in the total before the first questionnaire reply", async () => {
    const labels: string[] = [];
    const { app } = await ready(SENTENCES, {
      scoreDocument: (async () => {
        labels.push(q("#progress-label").textContent ?? "");
        return sample;
      }) as unknown as Deps["scoreDocument"],
      scoreDirect: (async () => fakeBlock) as unknown as Deps["scoreDirect"],
    });
    tick();
    const d = directRequestCount(SENTENCES).requests;
    const batches = testKeys.reduce((n, t) => n + Math.ceil(data.tests[t]!.propositions.length / 12), 0);
    button("Score").click();
    await flush();
    expect(labels[0]).toBe(`Scoring 0 of ${batches * app.state.runs + d} requests`);
  });
  it("turns the opt-in off and disables it when the text has no passages to place", async () => {
    const SHORT = "Yes. No. Maybe. I see. Go now.";
    expect(directRequestCount(SHORT).requests).toBe(0);
    const { app } = await ready();
    tick();
    expect(app.state.direct).toBe(true);
    app.setText(SHORT);
    await settle();
    expect(app.state.direct).toBe(false);
    expect(box().checked).toBe(false);
    expect(box().disabled).toBe(true);
    expect(q("#direct-cost").textContent).toContain("no passages");
  });
  it("locks the checkbox while running", async () => {
    await ready(SENTENCES, {
      scoreDocument: (() => new Promise(() => {})) as unknown as Deps["scoreDocument"],
    });
    tick();
    button("Score").click();
    await flush();
    expect(box().disabled).toBe(true);
  });
  it("cancel during the direct stage aborts both and keeps nothing", async () => {
    let seen: AbortSignal | undefined;
    const { app } = await ready(SENTENCES, {
      scoreDirect: ((_t: string, _a: unknown, opts: { signal?: AbortSignal }) => {
        seen = opts.signal;
        return new Promise((_res, rej) => opts.signal?.addEventListener("abort", () => rej(opts.signal?.reason)));
      }) as unknown as Deps["scoreDirect"],
    });
    tick();
    button("Score").click();
    await flush();
    button("Cancel").click();
    await flush();
    expect(seen?.aborted).toBe(true);
    expect(app.state.result).toBeNull();
    expect(document.body.textContent).toContain("Cancelled. Nothing was kept.");
  });
  it("a direct failure after the questionnaire succeeded adds nothing, says which stage failed and hides the key", async () => {
    const { app } = await ready(SENTENCES, {
      scoreDirect: (async () => {
        throw new ProviderError("server", `upstream said ${KEY} is bad`);
      }) as unknown as Deps["scoreDirect"],
    });
    tick();
    button("Score").click();
    await flush();
    expect(app.state.result).toBeNull();
    expect(q(".failure").textContent).toContain("The provider had an error");
    expect(q(".failure").textContent).toMatch(/direct placement stage/i);
    expect(pageTextWithoutKeyInput()).not.toContain(KEY);
    expect(pageTextWithoutKeyInput()).not.toContain("FAKEKEY0123");
  });
  it("a questionnaire failure never reaches the direct stage", async () => {
    await ready(SENTENCES, {
      scoreDocument: (async () => {
        throw new ProviderError("server", "boom");
      }) as unknown as Deps["scoreDocument"],
    });
    tick();
    button("Score").click();
    await flush();
    expect(calls.direct.length).toBe(0);
    expect(q(".failure").textContent).not.toMatch(/direct placement stage/i);
  });
  it("is not remembered: a fresh page starts unchecked", async () => {
    await ready();
    tick();
    setup();
    expect(box().checked).toBe(false);
  });
});

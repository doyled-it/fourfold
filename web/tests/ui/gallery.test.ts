import { parseHTML } from "linkedom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createKeyStore } from "../../src/providers/storage";
import type { ResultDict } from "../../src/scoring/aggregate";
import { createApp, type Deps } from "../../src/ui/app";
import { createCompareStore } from "../../src/ui/compareStore";
import { axis, compass } from "./fixtures";

const flush = () => new Promise((r) => setTimeout(r, 0));

function result(source: string): ResultDict {
  return {
    schema: 2,
    source,
    model: "anthropic / claude-haiku-5-5",
    runs: 3,
    seed: 1,
    tests: { compass: compass({ economic: axis(), social: axis() }) },
  };
}

interface Entry {
  id: string;
  group: "classic" | "modern";
  topic?: string;
  side?: "for" | "against";
  title: string;
  author: string;
  outlet: string;
  date: string;
  link: string;
  license: "public-domain" | "copyright";
  expected: string | null;
  why: string;
  model: string;
  scored_on: string;
  file: string;
  quadrant: { economic: number | null; social: number | null };
}

function entry(over: Partial<Entry> & { id: string }): Entry {
  return {
    group: "classic",
    title: `Title ${over.id}`,
    author: "An Author",
    outlet: "Project Gutenberg",
    date: "1859",
    link: `https://example.org/${over.id}`,
    license: "public-domain",
    expected: null,
    why: "Test",
    model: "claude-haiku-5-5",
    scored_on: "2026-12-23",
    file: `${over.id}.json`,
    quadrant: { economic: 0.4, social: -0.3 },
    ...over,
  };
}

const ENTRIES: Entry[] = [
  entry({ id: "liberty", title: "On Liberty", author: "J. S. Mill" }),
  entry({ id: "law", title: "The Law", author: "Bastiat", date: "1850" }),
  entry({ id: "against", group: "modern", topic: "Taxing billionaires", side: "against", title: "Bait and switch", author: "Laura Williams", outlet: "Reason", date: "2026-02-03", license: "copyright" }),
  entry({ id: "for", group: "modern", topic: "Taxing billionaires", side: "for", title: "The Year of the Billionaire Tax", author: "A Writer", outlet: "Jacobin", date: "2026-01-23", license: "copyright" }),
];

type Win = { Event: typeof Event };
let win: Win;
let fetched: string[];
let fetchText: (path: string) => Promise<string>;
let compare: ReturnType<typeof createCompareStore>;

function setup(over: { entries?: Entry[]; files?: Record<string, string>; fetchText?: Deps["fetchText"] } = {}) {
  const { document, window } = parseHTML('<!doctype html><html><body><main id="app"></main></body></html>');
  win = window as unknown as Win;
  (globalThis as unknown as { document: Document }).document = document as unknown as Document;
  fetched = [];
  compare = createCompareStore();
  const index = JSON.stringify({ examples: over.entries ?? ENTRIES });
  fetchText = async (path: string) => {
    fetched.push(path);
    if (path === "examples/index.json") return index;
    const file = over.files?.[path] ?? JSON.stringify(result(path));
    return file;
  };
  const deps: Deps = {
    store: createKeyStore({ getItem: () => null, setItem() {}, removeItem() {}, clear() {}, key: () => null, length: 0 } as Storage),
    extractFile: vi.fn(),
    extractUrl: vi.fn(),
    scoreDocument: vi.fn() as unknown as Deps["scoreDocument"],
    scoreDirect: vi.fn() as unknown as Deps["scoreDirect"],
    createAsk: vi.fn() as unknown as Deps["createAsk"],
    checkKey: async () => ({ ok: true }),
    fetchText: (over.fetchText ?? fetchText) as Deps["fetchText"],
    saveFile: vi.fn(),
    compare,
  };
  createApp(document.getElementById("app") as unknown as HTMLElement, deps);
  return document;
}

const q = <T extends Element>(sel: string): T => document.querySelector(sel) as unknown as T;
const qa = (sel: string): Element[] => [...document.querySelectorAll(sel)];

async function openGallery(): Promise<void> {
  const details = q<HTMLDetailsElement>("details.gallery-disclosure");
  details.setAttribute("open", "");
  details.dispatchEvent(new win.Event("toggle"));
  await flush();
}
const picks = (): HTMLButtonElement[] => qa(".gallery-pick") as HTMLButtonElement[];
const pickByTitle = (title: string): HTMLButtonElement => picks().find((b) => b.textContent?.includes(title)) as HTMLButtonElement;

beforeEach(() => setup());

describe("gallery list", () => {
  it("lists classics first, then each topic as a labelled group with for before against", async () => {
    await openGallery();
    const groups = qa(".gallery-group").map((g) => ({
      label: g.querySelector(".gallery-label")?.textContent,
      titles: [...g.querySelectorAll(".gallery-pick .gallery-title")].map((t) => t.textContent),
    }));
    expect(groups).toEqual([
      { label: "Classic texts (public domain)", titles: ["On Liberty", "The Law"] },
      { label: "Taxing billionaires", titles: ["The Year of the Billionaire Tax", "Bait and switch"] },
    ]);
  });
});

describe("gallery loading state", () => {
  it("shows Loading examples only after 300 ms of waiting", async () => {
    setup({ fetchText: () => new Promise<string>(() => {}) });
    await openGallery();
    expect(q(".gallery-panel").textContent).not.toContain("Loading examples");
    await new Promise((r) => setTimeout(r, 350));
    expect(q(".gallery-panel").textContent).toContain("Loading examples...");
  });
});

describe("gallery entries", () => {
  it("names each entry with title, author and date or outlet, and marks the quadrant in words", async () => {
    await openGallery();
    const law = pickByTitle("The Law");
    expect(law.tagName).toBe("BUTTON");
    expect(law.textContent).toContain("Bastiat");
    expect(law.textContent).toContain("1850");
    expect(law.getAttribute("aria-label") ?? law.textContent).toContain("libertarian right");
    const reason = pickByTitle("Bait and switch");
    expect(reason.textContent).toContain("Reason");
    expect(reason.textContent).toContain("3 Feb 2026");
  });
  it("draws an outlined grey mark when the quadrant is unknown", async () => {
    setup({ entries: [entry({ id: "nq", title: "No Quadrant", quadrant: { economic: null, social: null } })] });
    await openGallery();
    expect(q(".gallery-mark").className).toContain("is-unknown");
    expect(q(".gallery-pick").getAttribute("aria-label")).toContain("no quadrant");
  });
  it("loads the index once, on first open, however often it is toggled", async () => {
    expect(fetched).toEqual([]);
    await openGallery();
    await openGallery();
    expect(fetched).toEqual(["examples/index.json"]);
  });
  it("says there are no examples when the index is empty", async () => {
    setup({ entries: [] });
    await openGallery();
    expect(q(".gallery-panel").textContent).toContain("No examples are available.");
    expect(picks().length).toBe(0);
  });
  it("shows an error next to a retry button when the index fails, and retry loads it", async () => {
    let fail = true;
    const index = JSON.stringify({ examples: ENTRIES });
    setup({ fetchText: async () => { if (fail) throw new Error("offline"); return index; } });
    await openGallery();
    expect(q(".gallery-panel .error").textContent).toMatch(/could not be loaded/i);
    const retry = qa(".gallery-panel button").find((b) => b.textContent?.includes("Try again")) as HTMLButtonElement;
    fail = false;
    retry.click();
    await flush();
    expect(picks().length).toBe(4);
    expect(q(".gallery-panel .error")).toBeNull();
  });
  it("treats a malformed index as a failed load", async () => {
    setup({ fetchText: async () => "{not json" });
    await openGallery();
    expect(q(".gallery-panel .error").textContent).toMatch(/could not be loaded/i);
  });
});

describe("picking an example", () => {
  it("fetches the result file, opens it in the Score view, closes the gallery and shows the banner", async () => {
    await openGallery();
    pickByTitle("On Liberty").click();
    await flush();
    expect(fetched).toContain("examples/liberty.json");
    expect(q('[role="tabpanel"] h3').textContent).toBe("Political Compass");
    expect(q("details.gallery-disclosure").hasAttribute("open")).toBe(false);
    const banner = q(".example-banner").textContent ?? "";
    expect(banner).toContain("Stored example");
    expect(banner).toContain("On Liberty");
    expect(banner).toContain("J. S. Mill");
    expect(banner).toContain("claude-haiku-5-5");
    expect(banner).toContain("23 Dec 2026");
    const link = q<HTMLAnchorElement>(".example-banner a");
    expect(link.getAttribute("href")).toBe("https://example.org/liberty");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });
  it("shows the copyright notice for copyrighted entries only", async () => {
    await openGallery();
    pickByTitle("On Liberty").click();
    await flush();
    expect(q(".example-copy")).toBeNull();
    await openGallery();
    pickByTitle("Bait and switch").click();
    await flush();
    expect(q(".example-copy").textContent).toMatch(/full text is not stored/i);
  });
  it("shows an error and keeps the gallery open when the result file fails to load", async () => {
    const base = fetchText;
    setup({ fetchText: async (p: string) => { if (p === "examples/law.json") throw new Error("404"); return base(p); } });
    await openGallery();
    pickByTitle("The Law").click();
    await flush();
    expect(q(".gallery-panel .error").textContent).toMatch(/could not be loaded/i);
    expect(q(".example-banner")).toBeNull();
    expect(q("details.gallery-disclosure").hasAttribute("open")).toBe(true);
  });
  it("drops a pick error when the gallery is collapsed from its summary", async () => {
    const base = fetchText;
    setup({ fetchText: async (p: string) => { if (p === "examples/law.json") throw new Error("404"); return base(p); } });
    await openGallery();
    pickByTitle("The Law").click();
    await flush();
    expect(q(".gallery-panel .error")).not.toBeNull();
    const details = q<HTMLDetailsElement>("details.gallery-disclosure");
    details.removeAttribute("open");
    details.dispatchEvent(new win.Event("toggle"));
    await flush();
    details.setAttribute("open", "");
    details.dispatchEvent(new win.Event("toggle"));
    await flush();
    expect(q(".gallery-panel .error")).toBeNull();
  });
  it("marks the entry as loading while its file is on the way", async () => {
    let release: (v: string) => void = () => {};
    const base = fetchText;
    setup({ fetchText: (p: string) => (p === "examples/law.json" ? new Promise<string>((r) => (release = r)) : base(p)) });
    await openGallery();
    pickByTitle("The Law").click();
    const law = pickByTitle("The Law");
    expect(law.getAttribute("aria-busy")).toBe("true");
    expect(law.textContent).toContain("Loading");
    release(JSON.stringify(result("law")));
    await flush();
    expect(q(".example-banner")).not.toBeNull();
  });
  it("clears the banner when a normal result file is opened", async () => {
    await openGallery();
    pickByTitle("On Liberty").click();
    await flush();
    const input = q<HTMLInputElement>("#result-file");
    const file = { name: "mine.json", text: async () => JSON.stringify(result("mine")) } as unknown as File;
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    input.dispatchEvent(new win.Event("change"));
    await flush();
    expect(q(".example-banner")).toBeNull();
  });
  it("names the comparison set after the result's source", async () => {
    await openGallery();
    pickByTitle("The Law").click();
    await flush();
    const add = qa("button").find((b) => b.textContent?.trim() === "Add to comparison") as HTMLButtonElement;
    add.click();
    expect(compare.sets().map((s) => s.name)).toEqual(["examples/law.json"]);
  });
  it("offers download as usual", async () => {
    await openGallery();
    pickByTitle("The Law").click();
    await flush();
    expect(qa("button").some((b) => b.textContent?.trim() === "Download result")).toBe(true);
  });
});

describe("keyboard", () => {
  it("Escape closes the gallery and returns focus to its toggle", async () => {
    await openGallery();
    const toggle = q<HTMLElement>("details.gallery-disclosure summary");
    const focus = vi.spyOn(toggle, "focus");
    const key = new win.Event("keydown", { bubbles: true });
    Object.defineProperty(key, "key", { value: "Escape" });
    pickByTitle("The Law").dispatchEvent(key);
    expect(q("details.gallery-disclosure").hasAttribute("open")).toBe(false);
    expect(focus).toHaveBeenCalled();
  });
});

// The example gallery: a disclosure on the Score tab that lists stored results
// for known texts. The index (public/examples/index.json) loads once, on first
// open. A result file loads when its entry is picked; the app opens it.
import { quadrantName } from "../scoring/agreement";
import { h, replace } from "./dom";
import { icon } from "./icons";

export interface GalleryEntry {
  id: string;
  group: "classic" | "modern";
  topic: string | null;
  side: "for" | "against" | null;
  title: string;
  author: string;
  outlet: string;
  date: string;
  link: string;
  license: "public-domain" | "copyright";
  model: string;
  scoredOn: string;
  file: string;
  quadrant: { economic: number | null; social: number | null };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const str = (v: unknown): v is string => typeof v === "string" && v !== "";
const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** "2026-02-03" becomes "3 Feb 2026", "2025-09" "Sep 2025", anything else is kept as written. */
export function formatDate(date: string): string {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(date);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  if (!m || !month) return date;
  return m[3] ? `${Number(m[3])} ${month} ${m[1]}` : `${month} ${m[1]}`;
}

/** Read the index. Entries that do not fit the contract are dropped; a wrong shape throws. */
export function parseIndex(text: string): GalleryEntry[] {
  const raw: unknown = JSON.parse(text);
  if (!isObject(raw) || !Array.isArray(raw["examples"])) throw new Error("Not an example index.");
  const out: GalleryEntry[] = [];
  for (const e of raw["examples"] as unknown[]) {
    if (!isObject(e)) continue;
    const { id, group, title, author, outlet, date, link, license, model, scored_on, file } = e;
    if (!str(id) || !str(title) || !str(file) || !/^[A-Za-z0-9._-]+\.json$/.test(file)) continue;
    if (group !== "classic" && group !== "modern") continue;
    const q = isObject(e["quadrant"]) ? e["quadrant"] : {};
    out.push({
      id,
      group,
      topic: str(e["topic"]) ? e["topic"] : null,
      side: e["side"] === "for" || e["side"] === "against" ? e["side"] : null,
      title,
      author: str(author) ? author : "",
      outlet: str(outlet) ? outlet : "",
      date: str(date) ? date : "",
      link: str(link) && /^https?:\/\//i.test(link) ? link : "",
      license: license === "copyright" ? "copyright" : "public-domain",
      model: str(model) ? model : "",
      scoredOn: str(scored_on) ? scored_on : "",
      file,
      quadrant: { economic: numOrNull(q["economic"]), social: numOrNull(q["social"]) },
    });
  }
  return out;
}

export interface GalleryGroup {
  label: string;
  entries: GalleryEntry[];
}

/** Classics first, then one group per topic in index order, "for" before "against". */
export function groupEntries(entries: readonly GalleryEntry[]): GalleryGroup[] {
  const groups: GalleryGroup[] = [];
  const classics = entries.filter((e) => e.group === "classic");
  if (classics.length > 0) groups.push({ label: "Classic texts (public domain)", entries: classics });
  const byTopic = new Map<string, GalleryEntry[]>();
  for (const e of entries.filter((x) => x.group === "modern")) {
    const topic = e.topic ?? "Other modern pieces";
    byTopic.set(topic, [...(byTopic.get(topic) ?? []), e]);
  }
  const rank = (e: GalleryEntry): number => (e.side === "for" ? 0 : e.side === "against" ? 1 : 2);
  for (const [label, list] of byTopic) groups.push({ label, entries: [...list].sort((a, b) => rank(a) - rank(b)) });
  return groups;
}

/** The line under a title: author with date for classics, author, outlet and date for modern pieces. */
export function byline(e: GalleryEntry): string {
  const date = formatDate(e.date);
  const parts = e.group === "classic" ? [e.author, date] : [e.author, e.outlet, date];
  return parts.filter((p) => p !== "").join(", ");
}

const QUADRANT_CELLS = ["authoritarian left", "authoritarian right", "libertarian left", "libertarian right"];
const CELL_TINT = ["red", "blue", "green", "yellow"];

function mark(e: GalleryEntry): HTMLElement {
  const name = quadrantName(e.quadrant.economic, e.quadrant.social);
  const on = name === null ? -1 : QUADRANT_CELLS.indexOf(name);
  return h(
    "span",
    { class: on < 0 ? "gallery-mark is-unknown" : "gallery-mark", "aria-hidden": "true" },
    CELL_TINT.map((tint, i) => h("i", { class: `tint-${tint}${i === on ? " on" : ""}` })),
  );
}

/** A pick failure whose message is fit to show the visitor. Any other error gets a generic line. */
export class PickError extends Error {}

export interface GalleryOptions {
  fetchText: (path: string) => Promise<string>;
  /** Open one entry. Resolves when it is on screen, rejects with a message-free error when it cannot be. */
  pick: (entry: GalleryEntry) => Promise<void>;
}

export interface Gallery {
  /** The disclosure: a summary that is the "See an example" button. */
  details: HTMLDetailsElement;
  panel: HTMLElement;
  close(): void;
}

export function createGallery(opts: GalleryOptions): Gallery {
  const summary = h("summary", { class: "btn gallery-toggle" }, icon("example"), "See an example") as HTMLElement;
  const details = h("details", { class: "gallery-disclosure" }, summary) as HTMLDetailsElement;
  const panel = h("div", { class: "gallery-panel card", hidden: true });

  let entries: GalleryEntry[] | null = null;
  let loading = false;
  let loadFailed = false;
  let pickError: string | null = null;
  let busyId: string | null = null;
  let loadingTimer: ReturnType<typeof setTimeout> | null = null;
  let slowShown = false;

  const isOpen = (): boolean => details.hasAttribute("open");

  async function loadIndex(): Promise<void> {
    if (loading || entries !== null) return;
    loading = true;
    loadFailed = false;
    slowShown = false;
    loadingTimer = setTimeout(() => {
      slowShown = true;
      draw();
    }, 300);
    draw();
    try {
      entries = parseIndex(await opts.fetchText("examples/index.json"));
    } catch {
      loadFailed = true;
    } finally {
      loading = false;
      if (loadingTimer) clearTimeout(loadingTimer);
      draw();
    }
  }

  async function choose(entry: GalleryEntry): Promise<void> {
    if (busyId !== null) return;
    busyId = entry.id;
    pickError = null;
    draw();
    try {
      await opts.pick(entry);
      busyId = null;
      close(false);
    } catch (error) {
      busyId = null;
      pickError = error instanceof PickError ? error.message : `"${entry.title}" could not be loaded. Check your connection and try again.`;
    }
    draw();
  }

  function entryButton(e: GalleryEntry): HTMLElement {
    const busy = busyId === e.id;
    const name = quadrantName(e.quadrant.economic, e.quadrant.social);
    const where = name === null ? "no quadrant" : `${name} quadrant`;
    return h(
      "li",
      {},
      h(
        "button",
        {
          type: "button",
          class: "gallery-pick",
          "aria-busy": busy ? "true" : null,
          disabled: busyId !== null && !busy,
          "aria-label": `${e.title}, ${byline(e)}, ${where}`,
          onClick: () => void choose(e),
        },
        mark(e),
        h("span", { class: "gallery-title" }, e.title),
        h("span", { class: "gallery-meta" }, busy ? "Loading..." : byline(e)),
      ),
    );
  }

  function draw(): void {
    if (!isOpen()) {
      panel.setAttribute("hidden", "");
      return;
    }
    panel.removeAttribute("hidden");
    if (loadFailed) {
      replace(
        panel,
        h(
          "div",
          { class: "error", role: "alert" },
          icon("alert"),
          h("span", {}, "The examples could not be loaded. Check your connection and try again."),
          h("button", { type: "button", class: "btn", onClick: () => void retry() }, icon("retry"), "Try again"),
        ),
      );
      return;
    }
    if (entries === null) {
      replace(panel, h("p", { class: "gallery-note", role: "status" }, slowShown ? "Loading examples..." : ""));
      return;
    }
    if (entries.length === 0) {
      replace(panel, h("p", { class: "gallery-note" }, "No examples are available."));
      return;
    }
    replace(
      panel,
      h("p", { class: "gallery-note" }, "Stored results for known texts. Pick one to open it, then add it to the comparison to set it beside your own results."),
      groupEntries(entries).map((g) => {
        const modernGroup = g.entries[0]?.group === "modern";
        return h(
          "section",
          { class: modernGroup ? "gallery-group is-pair" : "gallery-group" },
          h("h3", { class: "gallery-label" }, g.label),
          h("ul", { class: "gallery-list" }, g.entries.map(entryButton)),
        );
      }),
      pickError ? h("div", { class: "error", role: "alert" }, icon("alert"), h("span", {}, pickError)) : null,
    );
  }

  async function retry(): Promise<void> {
    loadFailed = false;
    await loadIndex();
  }

  function close(returnFocus: boolean): void {
    details.removeAttribute("open");
    pickError = null;
    draw();
    if (returnFocus) summary.focus();
  }

  details.addEventListener("toggle", () => {
    if (isOpen()) void loadIndex();
    else pickError = null;
    draw();
  });
  const onKey = (event: Event): void => {
    if ((event as KeyboardEvent).key === "Escape" && isOpen()) {
      event.preventDefault();
      close(true);
    }
  };
  details.addEventListener("keydown", onKey);
  panel.addEventListener("keydown", onKey);

  return { details, panel, close: () => close(false) };
}

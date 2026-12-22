// The page. createApp builds the three input steps once (so typing is never
// interrupted by a re-render) and refresh() brings every dynamic part in step
// with the state object. Results are re-rendered as a block.
//
// The API key is read from the key input or the key store at the moment it is
// needed. It is never copied into the state object, the DOM text, a URL, a log
// or an error message.
import { checkKey as realCheckKey } from "../providers/keycheck";
import { createAsk as realCreateAsk } from "../providers/ask";
import { RELAY_ENABLED } from "../providers/config";
import { detectConfidence } from "../providers/detect";
import { ProviderError } from "../providers/errors";
import { PROVIDERS, providerInfo } from "../providers/providers";
import { redact } from "../providers/redact";
import type { KeyStore } from "../providers/storage";
import type { ProviderId } from "../providers/types";
import { charLimitFor, checkLength, estimateCalls, estimateInputTokens } from "../extract/limits";
import type { ExtractedDocument } from "../extract/types";
import type { ResultDict } from "../scoring/aggregate";
import { data, testKeys } from "../scoring/data";
import { directRequestCount, scoreDirect as realScoreDirect } from "../scoring/directRun";
import { scoreDocument as realScoreDocument } from "../scoring/run";
import { defaultSetName, type CompareStore } from "./compareStore";
import { h, replace, show } from "./dom";
import { describeFailure } from "./errors";
import { byline, createGallery, formatDate, PickError, type GalleryEntry } from "./gallery";
import { icon } from "./icons";
import { parseResultFile, resultFileName, serialiseResult } from "./resultFile";
import { renderResults } from "./results";
import {
  createState,
  DIRECT_COUNT_DEBOUNCE_MS,
  DIRECT_WARN_REQUESTS,
  directAvailability,
  forgetKey,
  optInRelay,
  resolveProvider,
  scoreReadiness,
  setProvider,
  syncKey,
  type AppState,
  type DocMode,
} from "./state";

const BATCH_SIZE = 12;
const CONCURRENCY = 3;
const RELAY_SENTENCE = "Relay mode sends your key through fourfold's server to OpenAI so the request can work. The server does not store or log it.";

export interface Deps {
  store: KeyStore;
  extractFile: (file: File) => Promise<ExtractedDocument>;
  extractUrl: (url: string, deps?: { signal?: AbortSignal }) => Promise<ExtractedDocument>;
  scoreDocument: typeof realScoreDocument;
  scoreDirect: typeof realScoreDirect;
  createAsk: typeof realCreateAsk;
  checkKey: typeof realCheckKey;
  /** Fetch a text file relative to the page, such as examples/index.json. Rejects on a failed request. */
  fetchText: (path: string) => Promise<string>;
  saveFile: (name: string, text: string, type?: string) => void;
  /** The comparison sets, when the page has a Compare tab. */
  compare?: CompareStore;
}

export interface App {
  state: AppState;
  /** Set the document text, as if pasted. Used by tests. */
  setText(text: string): void;
}

/** Select an option by value. The fallback is for DOM implementations whose select.value is read-only. */
function setSelect(select: HTMLSelectElement, value: string): void {
  try {
    select.value = value;
  } catch {
    for (const option of Array.from(select.options)) {
      if (option.value === value) option.setAttribute("selected", "");
      else option.removeAttribute("selected");
    }
  }
}

const fmtInt = (n: number): string => n.toLocaleString("en-US");
function fmt(n: number): string {
  return n.toLocaleString("en-US");
}

function passagesBy(c: { passages: number; scales: number }): string {
  return `${fmt(c.passages)} ${c.passages === 1 ? "passage" : "passages"} x ${c.scales} scales`;
}

function approx(n: number): string {
  if (n < 1000) return String(n);
  const digits = String(Math.round(n)).length;
  const step = 10 ** (digits - 2);
  return fmtInt(Math.round(n / step) * step);
}

function prefersReducedMotion(): boolean {
  try {
    return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  } catch {
    return false;
  }
}

export function createApp(root: HTMLElement, deps: Deps): App {
  const state = createState();
  let modelEdited = false;
  let lastProvider: ProviderId | null | undefined;
  let controller: AbortController | null = null;

  // The direct request count splits the text, so it is computed once per
  // (text, hidden names) pair, cached, and debounced while the visitor types.
  type DirectCount = { passages: number; scales: number; requests: number } | { error: string };
  let directCache: { key: string; value: DirectCount } | null = null;
  let directTimer: ReturnType<typeof setTimeout> | null = null;
  const hideList = (): string[] => state.hide.split(",").map((s) => s.trim()).filter((s) => s !== "");
  const directKey = (): string => `${state.hide}\u0000${state.text}`;
  function computeDirectCount(): DirectCount {
    try {
      return directRequestCount(state.text, undefined, undefined, hideList());
    } catch (e) {
      return { error: e instanceof Error ? e.message : "This text cannot be split into passages." };
    }
  }
  function currentDirectCount(): DirectCount | null {
    if (state.text === "") return null;
    if (directCache && directCache.key === directKey()) return directCache.value;
    if (directTimer === null) {
      directTimer = setTimeout(() => {
        directTimer = null;
        directCache = { key: directKey(), value: computeDirectCount() };
        refresh();
      }, DIRECT_COUNT_DEBOUNCE_MS);
    }
    return null;
  }
  let extractController: AbortController | null = null;
  /** The name of the result file on screen, when it came from one. */
  let resultFile: string | null = null;

  // ---------------------------------------------------------------- step 1
  const modeRadios = (["paste", "file", "url"] as DocMode[]).map((mode) => {
    const labels: Record<DocMode, string> = { paste: "Paste", file: "File", url: "URL" };
    const input = h("input", { type: "radio", name: "doc-mode", value: mode, id: `mode-${mode}`, class: "seg-input" }) as HTMLInputElement;
    input.addEventListener("change", () => {
      state.docMode = mode;
      refresh();
    });
    return { mode, input, label: h("label", { class: "seg-label", for: `mode-${mode}` }, labels[mode]) };
  });
  const segmented = h(
    "fieldset",
    { class: "seg" },
    h("legend", { class: "visually-hidden" }, "Where the text comes from"),
    modeRadios.map((r) => [r.input, r.label]),
  );

  const textarea = h("textarea", {
    id: "doc-text",
    class: "textarea",
    rows: 9,
    spellcheck: "false",
    placeholder: "Paste the text of an essay, article or chapter.",
  }) as HTMLTextAreaElement;
  const onText = (): void => {
    state.text = textarea.value;
    if (state.text === "") state.source = null;
    state.extractError = null;
    refresh();
  };
  textarea.addEventListener("input", onText);
  const pastePanel = h("div", { class: "doc-panel" }, h("label", { for: "doc-text", class: "label" }, "Text to score"), textarea);

  const fileInput = h("input", { type: "file", id: "doc-file", accept: ".txt,.md,.markdown,.html,.htm,.pdf,.docx", hidden: true }) as HTMLInputElement;
  const dropzone = h(
    "div",
    { class: "dropzone" },
    icon("upload"),
    h("p", {}, "Drop a file here, or"),
    h("button", { type: "button", class: "btn", onClick: () => fileInput.click() }, "Choose a file"),
    h("p", { class: "muted" }, "Works with .txt, .md, .html, .pdf and .docx files up to 10 MB."),
  );
  for (const type of ["dragenter", "dragover"]) {
    dropzone.addEventListener(type, (e) => {
      e.preventDefault();
      dropzone.classList.add("is-over");
    });
  }
  for (const type of ["dragleave", "drop"]) dropzone.addEventListener(type, () => dropzone.classList.remove("is-over"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    const file = (e as DragEvent).dataTransfer?.files?.[0];
    if (file) void loadFile(file);
  });
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) void loadFile(file);
    fileInput.value = "";
  });
  const filePanel = h("div", { class: "doc-panel" }, fileInput, dropzone);

  const urlInput = h("input", {
    type: "url",
    id: "doc-url",
    class: "input",
    inputmode: "url",
    autocomplete: "off",
    placeholder: "https://example.org/essay",
  }) as HTMLInputElement;
  const fetchButton = h("button", { type: "button", class: "btn", onClick: () => void loadUrl() }, icon("link"), "Fetch") as HTMLButtonElement;
  urlInput.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Enter") {
      e.preventDefault();
      void loadUrl();
    }
  });
  const urlPanel = h(
    "div",
    { class: "doc-panel" },
    h("label", { for: "doc-url", class: "label" }, "Web address"),
    h("div", { class: "row" }, urlInput, fetchButton),
    h("p", { class: "muted" }, "Only text and HTML pages work. For a PDF, download it and use the File option."),
  );

  const extractStatus = h("div", { class: "status", role: "status" });
  const extractErrorBox = h("div", { class: "error", role: "alert" });
  const docStats = h("p", { class: "stats" });
  const limitNotice = h("div", { class: "notice" });
  const warningsBox = h("ul", { class: "warnings" });

  const step1 = h(
    "section",
    { class: "step", "aria-labelledby": "step1" },
    h("h2", { id: "step1" }, h("span", { class: "step-n" }, "1"), "Document"),
    segmented,
    pastePanel,
    filePanel,
    urlPanel,
    extractStatus,
    extractErrorBox,
    docStats,
    limitNotice,
    warningsBox,
  );

  // ---------------------------------------------------------------- step 2
  const keyInput = h("input", {
    type: "password",
    id: "api-key",
    class: "input",
    autocomplete: "off",
    autocapitalize: "off",
    autocorrect: "off",
    spellcheck: "false",
    "data-1p-ignore": "true",
    "data-lpignore": "true",
    "data-bwignore": "true",
    "data-form-type": "other",
  }) as HTMLInputElement;
  const detected = h("p", { class: "detected hint", id: "detected" });
  const providerSelect = h("select", { id: "provider", class: "input", "aria-describedby": "detected" }) as HTMLSelectElement;
  replace(
    providerSelect,
    h("option", { value: "" }, "Detect from the key"),
    PROVIDERS.map((p) => h("option", { value: p.id }, p.label)),
  );
  const modelInput = h("input", {
    type: "text",
    id: "model",
    class: "input",
    list: "model-list",
    autocomplete: "off",
    spellcheck: "false",
  }) as HTMLInputElement;
  const modelList = h("datalist", { id: "model-list" });
  const rememberBox = h("input", { type: "checkbox", id: "remember", class: "check" }) as HTMLInputElement;
  const forgetButton = h("button", { type: "button", class: "btn btn-quiet", onClick: () => doForget() }, "Forget my key");
  const checkButton = h("button", { type: "button", class: "btn", onClick: () => void doCheck() }, icon("key"), "Check key") as HTMLButtonElement;
  const keyStatus = h("div", { class: "status", role: "status" });
  const privacy = h("p", { class: "privacy" });
  const openaiNote = h("p", { class: "muted" });
  const notices = h("div", { class: "status", role: "status" });
  const relayCard = h("div", { class: "card relay" });

  const step2 = h(
    "section",
    { class: "step", "aria-labelledby": "step2" },
    h("h2", { id: "step2" }, h("span", { class: "step-n" }, "2"), "Model"),
    h("label", { for: "api-key", class: "label" }, "API key"),
    keyInput,
    h("label", { for: "provider", class: "label" }, "Provider"),
    providerSelect,
    detected,
    h("label", { for: "model", class: "label" }, "Model"),
    modelInput,
    modelList,
    h("label", { class: "check-row", for: "remember" }, rememberBox, "Remember this key on this device"),
    h("div", { class: "row wrap pair" }, checkButton, forgetButton),
    keyStatus,
    notices,
    privacy,
    openaiNote,
    relayCard,
  );

  // ---------------------------------------------------------------- step 3
  const runsSelect = h("select", { id: "runs", class: "input input-short" }) as HTMLSelectElement;
  replace(runsSelect, [3, 4, 5].map((n) => h("option", { value: n }, n === 3 ? "3 (default)" : String(n))));
  const hideInput = h("input", {
    type: "text",
    id: "hide",
    class: "input",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: "Jane Smith, Smith",
  }) as HTMLInputElement;
  const directBox = h("input", { type: "checkbox", class: "check", id: "direct", "aria-describedby": "direct-sub direct-cost" }) as HTMLInputElement;
  const directCost = h("p", { class: "direct-cost", id: "direct-cost" });
  const directWarn = h("div", { class: "notice direct-warn", role: "note" });
  const directOpt = h(
    "div",
    { class: "opt" },
    h("label", { class: "check-row", for: "direct" }, directBox, h("span", {}, "Also place with direct placement")),
    h(
      "p",
      { class: "direct-sub", id: "direct-sub" },
      "A second method. It rates each sentence of your text on its own and reports where the sentences sit on average. Results show both methods side by side.",
    ),
    directCost,
    directWarn,
  );
  const estimate = h("p", { class: "estimate" });
  const scoreButton = h("button", { type: "button", class: "btn btn-primary", id: "score", "aria-describedby": "score-reason", onClick: () => void startRun() }, icon("play"), "Score") as HTMLButtonElement;
  const cancelButton = h("button", { type: "button", class: "btn", onClick: () => controller?.abort() }, icon("close"), "Cancel") as HTMLButtonElement;
  const scoreReason = h("p", { class: "muted", id: "score-reason" });
  const progressLabel = h("p", { class: "status", id: "progress-label" });
  const progress = h("progress", { class: "progress", role: "progressbar", "aria-labelledby": "progress-label", max: 1, value: 0 }) as HTMLProgressElement;
  const progressBox = h("div", { class: "progress-box" }, progressLabel, progress);
  const failureBox = h("div", { class: "error failure", role: "alert" });
  const runNote = h("p", { class: "status", role: "status" });

  const step3 = h(
    "section",
    { class: "step", "aria-labelledby": "step3" },
    h("h2", { id: "step3" }, h("span", { class: "step-n" }, "3"), "Run"),
    h("label", { for: "runs", class: "label" }, "Runs"),
    runsSelect,
    h("p", { class: "muted" }, "Each run answers every proposition in a new shuffled order. More runs give a steadier range."),
    h("label", { for: "hide", class: "label" }, "Names to hide (optional)"),
    hideInput,
    h("p", { class: "muted" }, "Separate names with commas. They are replaced before the model reads the text."),
    directOpt,
    estimate,
    h("div", { class: "row wrap" }, scoreButton, cancelButton),
    scoreReason,
    progressBox,
    failureBox,
    runNote,
  );

  // --------------------------------------------------------------- results
  const gallery = createGallery({ fetchText: deps.fetchText, pick: (entry) => pickExample(entry) });
  const resultInput = h("input", { type: "file", id: "result-file", accept: ".json,application/json", hidden: true }) as HTMLInputElement;
  const loadButton = h("button", { type: "button", class: "btn", onClick: () => resultInput.click() }, icon("file"), "Load a result file");
  resultInput.addEventListener("change", () => {
    const file = resultInput.files?.[0];
    if (file) void doLoadResult(file);
    resultInput.value = "";
  });
  const loadError = h("div", { class: "error", role: "alert" });
  const exampleBanner = h("div", { class: "example-slot" });
  const resultsBox = h("div", { class: "results-box" });
  const resultsCol = h(
    "div",
    { class: "col-results" },
    h("div", { class: "row wrap tools pair" }, gallery.details, loadButton, resultInput),
    gallery.panel,
    loadError,
    exampleBanner,
    resultsBox,
  );

  const inputsCol = h("div", { class: "col-inputs" }, step1, step2, step3);
  const layout = h("div", { class: "layout" }, inputsCol, resultsCol);
  root.replaceChildren(layout);

  // ------------------------------------------------------------------ logic
  const keyValue = (): string => keyInput.value.trim();
  const provider = (): ProviderId | null => resolveProvider(state, keyValue());
  const limit = (): number => charLimitFor(modelInput.value.trim() || null);

  async function loadFile(file: File): Promise<void> {
    await extract(() => deps.extractFile(file));
  }
  async function loadUrl(): Promise<void> {
    const url = urlInput.value.trim();
    extractController = new AbortController();
    const signal = extractController.signal;
    await extract(() => deps.extractUrl(url, { signal }));
  }
  async function extract(work: () => Promise<ExtractedDocument>): Promise<void> {
    state.extracting = true;
    state.extractError = null;
    state.warnings = [];
    refresh();
    try {
      const doc = await work();
      state.text = doc.text;
      state.source = doc.source;
      state.warnings = doc.warnings;
      textarea.value = doc.text;
    } catch (error) {
      state.extractError = redact(error instanceof Error ? error.message : String(error), [keyValue()]);
    } finally {
      state.extracting = false;
      refresh();
    }
  }

  function doForget(): void {
    forgetKey(state, deps.store);
    keyInput.value = "";
    rememberBox.checked = false;
    refresh();
    keyInput.focus();
  }

  async function doCheck(): Promise<void> {
    const key = keyValue();
    const prov = provider();
    if (key === "" || prov === null) {
      state.keyCheck = { status: "failed", message: key === "" ? "Enter an API key first." : "Choose a provider first." };
      refresh();
      return;
    }
    state.keyCheck = { status: "checking" };
    refresh();
    const result = await deps.checkKey({ provider: prov, key, model: modelInput.value.trim() || providerInfo(prov).defaultModel, relay: state.relay });
    if (result.ok) {
      state.keyCheck = { status: "ok", message: "The key works." };
    } else {
      const f = describeFailure(new ProviderError(result.kind, result.message), [key], prov, state.relay);
      state.keyCheck = { status: "failed", message: `${f.title}. ${f.advice}` };
      if (result.suggestRelay || f.suggestRelay) state.relayOffer = true;
    }
    refresh();
  }

  async function startRun(): Promise<void> {
    const key = keyValue();
    const prov = provider();
    const model = modelInput.value.trim();
    const ready = scoreReadiness({ chars: checkLength(state.text, limit()).chars, limit: limit(), key, provider: prov, model, running: state.run.status === "running" });
    if (!ready.ok || prov === null) return;
    controller = new AbortController();
    const signal = controller.signal;
    const wantDirect = state.direct;
    const hide = hideList();
    const directTotal = wantDirect ? directRequestCount(state.text, undefined, undefined, hide).requests : 0;
    const questionnaireTotal = testKeys.reduce(
      (n, t) => n + Math.ceil((data.tests[t]?.propositions.length ?? 0) / BATCH_SIZE),
      0,
    ) * state.runs;
    state.run = { status: "running", done: 0, total: questionnaireTotal + directTotal, label: "Starting", failure: null, note: null, failedStage: null };
    state.loadError = null;
    refresh();
    let stage: "questionnaire" | "direct" = "questionnaire";
    try {
      const ask = deps.createAsk({ provider: prov, key, model, relay: state.relay });
      let qTotal = 0;
      const result = await deps.scoreDocument(state.text, ask, {
        runs: state.runs,
        hide,
        source: state.source,
        modelLabel: `${prov} / ${model}`,
        signal,
        batchSize: BATCH_SIZE,
        concurrency: CONCURRENCY,
        onProgress: (done, total, label) => {
          qTotal = total;
          state.run = { ...state.run, done, total: total + directTotal, label };
          refresh();
        },
      });
      let finished: ResultDict = result;
      if (wantDirect) {
        stage = "direct";
        const block = await deps.scoreDirect(state.text, ask, {
          hide,
          modelLabel: `${prov} / ${model}`,
          signal,
          onProgress: (done, total, label) => {
            state.run = { ...state.run, done: qTotal + done, total: qTotal + total, label };
            refresh();
          },
        });
        finished = { ...result, schema: 3, methods: { ...result.methods, direct: block } };
      }
      state.run = { status: "idle", done: 0, total: 0, label: "", failure: null, note: null, failedStage: null };
      showResult(finished);
    } catch (error) {
      const failure = describeFailure(error, [key], prov, state.relay);
      if (failure.suggestRelay) state.relayOffer = true;
      state.run = failure.cancelled
        ? { status: "idle", done: 0, total: 0, label: "", failure: null, note: "Cancelled. Nothing was kept.", failedStage: null }
        : { status: "failed", done: 0, total: 0, label: "", failure, note: null, failedStage: wantDirect ? stage : null };
      refresh();
    } finally {
      controller = null;
    }
  }

  function showResult(result: ResultDict, fileName: string | null = null, example: GalleryEntry | null = null): void {
    resultFile = fileName;
    renderExampleBanner(example);
    state.result = result;
    state.tab = Object.keys(result.tests).includes("compass") ? "compass" : (Object.keys(result.tests)[0] ?? "");
    state.loadError = null;
    refresh();
    renderResultsBlock();
    const heading = document.getElementById("results-heading");
    if (heading) {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView?.({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    }
  }

  /** Stops the shown results listening to the comparison; called before every redraw so listeners never pile up. */
  let stopWatchingCompare: (() => void) | null = null;
  function renderResultsBlock(): void {
    stopWatchingCompare?.();
    stopWatchingCompare = null;
    if (state.result === null) {
      replace(
        resultsBox,
        h(
          "div",
          { class: "empty" },
          h("h2", {}, "Results"),
          h("p", {}, "Nothing here yet. Fill in the three steps and press Score. To see what a result looks like first, open the example."),
        ),
      );
      return;
    }
    const result = state.result;
    replace(
      resultsBox,
      renderResults(result, {
        tab: state.tab,
        onTab: (key) => {
          const wasTab = document.activeElement?.getAttribute("role") === "tab";
          state.tab = key;
          renderResultsBlock();
          if (wasTab) document.getElementById(`tab-${key}`)?.focus();
        },
        onDownload: () => deps.saveFile(resultFileName(), serialiseResult(result)),
        compare: deps.compare && {
          isFull: () => deps.compare?.isFull() ?? true,
          add: () => {
            const made = deps.compare?.add(defaultSetName(result, resultFile), result);
            if (!made) return { ok: false, message: "" };
            return made.ok
              ? { ok: true, message: `Added to the comparison as ${made.set.name}. Open the Compare tab to see it.` }
              : { ok: false, message: made.message };
          },
          subscribe: (listener) => {
            const off = deps.compare?.subscribe(listener);
            stopWatchingCompare = off ?? null;
            return off ?? (() => {});
          },
        },
      }),
    );
  }

  /** Validate, then render. A render failure becomes a message, never a half drawn page. */
  function openResult(text: string, failure: string, fileName: string | null = null, example: GalleryEntry | null = null): void {
    const outcome = parseResultFile(text);
    if (!outcome.ok) {
      state.loadError = outcome.message;
      refresh();
      return;
    }
    try {
      showResult(outcome.result, fileName, example);
    } catch {
      state.result = null;
      renderResultsBlock();
      state.loadError = failure;
      refresh();
    }
  }

  function renderExampleBanner(entry: GalleryEntry | null): void {
    if (entry === null) {
      replace(exampleBanner);
      return;
    }
    const where = [entry.author, entry.outlet].filter((p) => p !== "").join(", ");
    const scored = [entry.model && `Scored with ${entry.model}`, entry.scoredOn && `on ${formatDate(entry.scoredOn)}`].filter(Boolean).join(" ");
    replace(
      exampleBanner,
      h(
        "div",
        { class: "example-banner", role: "status" },
        h("span", { class: "example-kicker" }, "Stored example"),
        h(
          "span",
          {},
          h("strong", {}, entry.title),
          `, ${byline(entry) === where ? where : `${where}, ${formatDate(entry.date)}`}. ${scored}. `,
          entry.link && h("a", { href: entry.link, target: "_blank", rel: "noopener noreferrer" }, "Read the text"),
        ),
      ),
      entry.license === "copyright" &&
        h("p", { class: "example-copy" }, "The full text is not stored here. This result keeps the scores and the short quotes the model cited, so you can check them against the original at the link."),
    );
  }

  /** Fetch the entry's result file and open it. Rejects when it cannot be loaded or shown. */
  async function pickExample(entry: GalleryEntry): Promise<void> {
    const text = await deps.fetchText(`examples/${entry.file}`);
    openResult(text, "This example could not be shown.", null, entry);
    if (state.loadError !== null) {
      const message = state.loadError;
      state.loadError = null;
      refresh();
      throw new PickError(message);
    }
  }

  async function doLoadResult(file: File): Promise<void> {
    try {
      openResult(await file.text(), "This result file could not be shown. It may be damaged.", file.name ?? null);
    } catch {
      state.loadError = "This result file could not be read.";
      refresh();
    }
  }

  // --------------------------------------------------------------- refresh
  function optionsFor(prov: ProviderId | null): string[] {
    if (prov === null) return PROVIDERS.map((p) => p.defaultModel);
    const info = providerInfo(prov);
    return [info.defaultModel, ...info.suggestedModels];
  }

  function relayCardContent(prov: ProviderId | null): void {
    const visible = RELAY_ENABLED && prov === "openai" && (state.relayOffer || state.relay);
    show(relayCard, visible);
    if (!visible) {
      replace(relayCard);
      return;
    }
    if (state.relay) {
      replace(
        relayCard,
        h("h3", {}, "Relay mode is on for this session"),
        h("p", {}, RELAY_SENTENCE),
        h("button", { type: "button", class: "btn", onClick: () => { state.relay = false; state.keyCheck = { status: "idle" }; refresh(); } }, "Turn relay off"),
      );
    } else {
      replace(
        relayCard,
        h("h3", {}, "OpenAI did not accept a direct call"),
        h("p", {}, "OpenAI may block calls made straight from a web page, and that is what seems to have happened. This is not necessarily a problem with your key."),
        h("p", {}, RELAY_SENTENCE),
        h("button", { type: "button", class: "btn btn-primary", onClick: () => { optInRelay(state, provider()); refresh(); } }, "Use relay for this session"),
      );
    }
  }

  function refresh(): void {
    const key = keyValue();
    const prov = provider();
    const info = prov ? providerInfo(prov) : null;

    // Provider and model follow the key until the visitor edits the model.
    if (prov !== lastProvider) {
      lastProvider = prov;
      replace(modelList, optionsFor(prov).map((m) => h("option", { value: m })));
      if (!modelEdited && info) modelInput.value = info.defaultModel;
      if (prov !== "openai" && state.relay) {
        state.relay = false;
        state.relayOffer = false;
      }
    }
    state.model = modelInput.value;
    state.runs = Number(runsSelect.value) || 3;
    state.hide = hideInput.value;
    state.remember = rememberBox.checked;

    // step 1
    for (const r of modeRadios) r.input.checked = r.mode === state.docMode;
    show(pastePanel, state.docMode === "paste");
    show(filePanel, state.docMode === "file");
    show(urlPanel, state.docMode === "url");
    fetchButton.disabled = state.extracting;
    dropzone.classList.toggle("is-busy", state.extracting);
    replace(extractStatus, state.extracting ? "Reading the document..." : state.source && state.text ? `Loaded ${state.source}. You can edit the text under Paste.` : "");
    show(extractStatus, extractStatus.textContent !== "");
    replace(extractErrorBox, state.extractError && [icon("alert"), h("span", {}, state.extractError)]);
    show(extractErrorBox, state.extractError !== null);
    const len = checkLength(state.text, limit());
    replace(docStats, `${fmtInt(len.chars)} characters. Limit for this model: ${fmtInt(len.limit)}.`);
    show(limitNotice, !len.ok);
    replace(
      limitNotice,
      !len.ok && [
        icon("warn"),
        h("p", {}, `This text is over the limit for ${modelInput.value.trim() || "the default model"} by ${fmtInt(len.chars - len.limit)} characters. Trim it, for example by cutting references or appendices, or choose a model with a longer window.`),
      ],
    );
    replace(warningsBox, state.warnings.map((w) => h("li", {}, icon("info"), h("span", {}, w))));
    show(warningsBox, state.warnings.length > 0);

    // step 2
    const conf = detectConfidence(key);
    replace(
      detected,
      prov && info
        ? `${state.providerOverride ? "Provider" : "Detected"}: ${info.label}${!state.providerOverride && conf === "medium" ? " (a guess)" : ""}`
        : key === "" ? "" : "Provider not recognised. Choose one above.",
    );
    layout.classList.toggle("has-result", state.result !== null);
    setSelect(providerSelect, state.providerOverride ?? "");
    checkButton.disabled = state.keyCheck.status === "checking";
    replace(keyStatus, state.keyCheck.status === "checking" ? "Checking the key..." : state.keyCheck.message && [icon(state.keyCheck.status === "ok" ? "ok" : "alert"), h("span", {}, state.keyCheck.message)]);
    keyStatus.className = `status${state.keyCheck.status === "failed" ? " is-error" : ""}`;
    replace(notices, state.notices.map((n) => h("p", {}, n)));
    replace(
      privacy,
      icon("shield"),
      state.relay
        ? "Relay mode is on: your key goes through fourfold's server to OpenAI for this session."
        : info
          ? `Your key stays in this browser and is sent only to ${info.label}.`
          : "Your key stays in this browser and is sent only to the provider you choose.",
    );
    show(openaiNote, prov === "openai");
    replace(
      openaiNote,
      RELAY_ENABLED
        ? "OpenAI may block direct calls from a browser. Use Check key to find out. If it is blocked, you can choose relay mode."
        : "OpenAI may block direct calls from a browser. If it does, this page cannot use OpenAI.",
    );
    relayCardContent(prov);

    // step 3
    const running = state.run.status === "running";
    const availability = directAvailability({ chars: len.chars, relay: state.relay });
    const count = availability.enabled ? currentDirectCount() : null;
    const countError = count !== null && "error" in count ? count.error : null;
    const counted = count !== null && !("error" in count) ? count : null;
    const directReady = counted !== null && counted.requests > 0;
    const noPassages = counted !== null && counted.requests === 0;
    if (!availability.enabled || countError !== null || noPassages) state.direct = false;
    const calls = estimateCalls(state.runs, testKeys, BATCH_SIZE);
    const tokens = estimateInputTokens(len.chars, calls);
    directBox.checked = state.direct;
    directBox.disabled = running || !availability.enabled || countError !== null || noPassages || (count === null && availability.enabled);
    directOpt.classList.toggle("is-on", state.direct);
    directOpt.classList.toggle("is-off", directBox.disabled);
    let costText = "";
    if (!availability.enabled) costText = availability.reason;
    else if (countError !== null) costText = `Direct placement cannot run on this text. ${countError}`;
    else if (counted === null) costText = "Counting the requests for this text...";
    else if (counted.requests === 0) costText = "Direct placement found no passages in this text.";
    else costText = `About ${fmt(counted.requests)} extra requests for this text (${passagesBy(counted)}). Each request is billed to your key by your provider.`;
    replace(directCost, costText);
    const warn = state.direct && counted !== null && counted.requests > DIRECT_WARN_REQUESTS;
    show(directWarn, warn);
    replace(
      directWarn,
      warn &&
        counted !== null && [
          icon("alert"),
          h(
            "div",
            {},
            h("span", { class: "notice-title" }, "A lot of requests"),
            h(
              "p",
              {},
              `About ${fmt(counted.requests)} requests (${passagesBy(counted)}), one sentence each. Each one spends your key, and a long text can run into your provider's rate limit. Shorten the text or leave this off if you are unsure.`,
            ),
          ),
        ],
    );
    replace(
      estimate,
      len.chars > 0 && [
        `Questionnaire: about ${calls} requests, roughly ${approx(tokens)} input tokens. This uses your own API credits.`,
        state.direct && directReady && counted !== null ? [h("br"), `Direct placement: about ${fmt(counted.requests)} requests (${passagesBy(counted)}).`] : null,
      ],
    );
    show(estimate, len.chars > 0);
    const ready = scoreReadiness({ chars: len.chars, limit: len.limit, key, provider: prov, model: modelInput.value, running });
    scoreButton.disabled = !ready.ok;
    show(scoreButton, !running);
    show(cancelButton, running);
    replace(scoreReason, !running && ready.reason);
    show(scoreReason, !running && !ready.ok);
    show(progressBox, running);
    replace(progressLabel, running ? `Scoring ${fmt(state.run.done)} of ${state.run.total ? fmt(state.run.total) : "?"} requests` : "");
    progress.setAttribute("max", String(Math.max(state.run.total, 1)));
    progress.setAttribute("value", String(state.run.done));
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", String(Math.max(state.run.total, 1)));
    progress.setAttribute("aria-valuenow", String(state.run.done));
    const failure = state.run.failure;
    show(failureBox, failure !== null);
    replace(
      failureBox,
      failure && [
        icon("alert"),
        h(
          "div",
          {},
          h("p", { class: "error-title" }, failure.title),
          h("p", {}, failure.advice),
          failure.detail !== "" && h("p", { class: "muted" }, failure.detail),
          failure.cancelled || state.run.failedStage === null ? null : h("p", { class: "muted" }, state.run.failedStage === "direct" ? "The direct placement stage failed, so nothing was added. The questionnaire finished but its result was not kept." : "The questionnaire stage failed, so nothing was added."),
          failure.suggestRelay && h("p", {}, "OpenAI is the provider that most often blocks browser calls. See the relay option in step 2."),
          h("button", { type: "button", class: "btn", onClick: () => void startRun() }, icon("retry"), "Retry"),
        ),
      ],
    );
    replace(runNote, state.run.note);
    show(runNote, state.run.note !== null);

    replace(loadError, state.loadError && [icon("alert"), h("span", {}, state.loadError)]);
    show(loadError, state.loadError !== null);
  }

  // ---------------------------------------------------------------- events
  keyInput.addEventListener("input", () => {
    state.keyCheck = { status: "idle" };
    syncKey(state, deps.store, provider(), keyInput.value);
    refresh();
  });
  providerSelect.addEventListener("change", () => {
    setProvider(state, providerSelect.value === "" ? null : (providerSelect.value as ProviderId));
    modelEdited = false;
    lastProvider = undefined; // make the model follow the new provider
    syncKey(state, deps.store, provider(), keyInput.value);
    refresh();
  });
  modelInput.addEventListener("input", () => {
    modelEdited = true;
    state.keyCheck = { status: "idle" };
    const prov = provider();
    if (prov) deps.store.savePrefs({ provider: prov, model: modelInput.value.trim() });
    refresh();
  });
  rememberBox.addEventListener("change", () => {
    state.remember = rememberBox.checked;
    syncKey(state, deps.store, provider(), keyInput.value);
    rememberBox.checked = state.remember;
    refresh();
  });
  directBox.addEventListener("change", () => {
    state.direct = directBox.checked;
    refresh();
  });
  runsSelect.addEventListener("change", refresh);
  hideInput.addEventListener("input", refresh);

  // A remembered key comes back into the input, never into the state object.
  const saved = deps.store.load();
  if (saved) {
    keyInput.value = saved.key;
    state.remember = true;
    rememberBox.checked = true;
    if (resolveProvider(state, saved.key) !== saved.provider) state.providerOverride = saved.provider;
    const prefs = deps.store.loadPrefs();
    if (prefs && prefs.provider === saved.provider && prefs.model !== "") {
      modelInput.value = prefs.model;
      modelEdited = true;
    }
  }
  renderResultsBlock();
  refresh();

  return {
    state,
    setText(text: string) {
      textarea.value = text;
      onText();
    },
  };
}

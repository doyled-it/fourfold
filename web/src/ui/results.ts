// Draw a result: tabs per test, then for the open test a heading, a summary
// line, the plot, a notice, the axis table and the per-proposition answers.
import { anyBelowFloor, belowFloor, cellClass, floorContent, floorNote } from "./floorCell";
import type { AxisResult, PropositionResult, ResultDict, TestResult } from "../scoring/aggregate";
import { data } from "../scoring/data";
import { h, replace } from "./dom";
import { icon } from "./icons";
import { renderMethodToggle, renderMethodsLegend, renderMethodsPanel, type MethodView } from "./methods";
import { mountPlot, plotModel } from "./plot";
import { axisStatus, capitalise, formatScore, percent, rangeText, summarize } from "./summary";

export interface ResultsOptions {
  /** The test key to show. */
  tab: string;
  onTab: (key: string) => void;
  onDownload: () => void;
  /** Present when the page has a comparison to add to. */
  compare?: {
    isFull: () => boolean;
    add: () => { ok: boolean; message: string };
    /** Calls the listener on every store change. Returns the function that stops listening. */
    subscribe?: (listener: () => void) => () => void;
  };
}

const ANSWER_LABELS = Object.fromEntries(data.scale.answers.map((a) => [a.id, a.label]));
const BASIS_LABELS = Object.fromEntries(data.scale.basis.map((b) => [b.id, b.label]));

function tally(counts: Record<string, number>, labels: Record<string, string>): string {
  return Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => `${labels[id] ?? id} ${n}`)
    .join(", ");
}

function axisRow(name: string, a: AxisResult): HTMLElement {
  const below = belowFloor(a);
  return h(
    "tr",
    { role: "row" },
    h("th", { scope: "row", role: "rowheader" }, capitalise(name)),
    h(
      "td",
      { class: cellClass("num", below), "data-label": "Point" },
      a.mean === null ? "not enough evidence" : floorContent(formatScore(a.mean), below),
    ),
    h("td", { class: cellClass("num range", below), "data-label": "Range" }, rangeText(a) || "none"),
    h("td", { class: "num", "data-label": "Spread across runs" }, a.spread === null ? "not measured" : formatScore(a.spread)),
    h("td", { class: "num", "data-label": "Evidence share" }, percent(a.evidence_share)),
    h("td", { class: "status-cell", "data-label": "Status" }, axisStatus(a)),
  );
}

function axisTable(test: TestResult): HTMLElement {
  return h(
    "div",
    { class: "table-wrap" },
    h(
      "table",
      { class: "axes", role: "table" },
      h("caption", {}, "Scores by axis, from -10 to 10"),
      h(
        "thead",
        { role: "rowgroup" },
        h(
          "tr",
          { role: "row" },
          h("th", { scope: "col", role: "columnheader" }, "Axis"),
          h("th", { scope: "col", role: "columnheader", class: "num" }, "Point"),
          h("th", { scope: "col", role: "columnheader", class: "num" }, "Range"),
          h("th", { scope: "col", role: "columnheader", class: "num" }, "Spread across runs"),
          h("th", { scope: "col", role: "columnheader", class: "num" }, "Evidence share"),
          h("th", { scope: "col", role: "columnheader" }, "Status"),
        ),
      ),
      h("tbody", { role: "rowgroup" }, Object.entries(test.axes).map(([name, a]) => axisRow(name, a))),
    ),
  );
}

/** The score of each run on each axis, in the order of the plot's numbered dots, then the mean. */
export function runTable(test: TestResult): HTMLElement | null {
  const entries = Object.entries(test.axes);
  const runs = Math.max(0, ...entries.map(([, a]) => a.per_run.length));
  if (runs === 0) return null;
  const cell = (v: number | null | undefined, label: string, below: boolean, withLabel = false): HTMLElement =>
    h(
      "td",
      { class: cellClass("num", below), "data-label": label },
      v === null || v === undefined ? "none" : floorContent(formatScore(v), below && withLabel),
    );
  const rows: HTMLElement[] = [];
  for (let i = 0; i < runs; i++) {
    rows.push(
      h(
        "tr",
        { role: "row" },
        h("th", { scope: "row", role: "rowheader" }, `Run ${i + 1}`),
        entries.map(([name, a]) => cell(a.per_run[i], capitalise(name), belowFloor(a))),
      ),
    );
  }
  rows.push(
    h(
      "tr",
      { role: "row", class: "mean-row" },
      h("th", { scope: "row", role: "rowheader" }, "Mean"),
      entries.map(([name, a]) => cell(a.mean, capitalise(name), belowFloor(a), true)),
    ),
  );
  return h(
    "div",
    { class: "table-wrap" },
    h(
      "table",
      { class: "runs", role: "table" },
      h("caption", {}, "Score of each run, from -10 to 10. The run numbers match the dots in the plot."),
      h(
        "thead",
        { role: "rowgroup" },
        h(
          "tr",
          { role: "row" },
          h("th", { scope: "col", role: "columnheader" }, "Run"),
          entries.map(([name]) => h("th", { scope: "col", role: "columnheader", class: "num" }, capitalise(name))),
        ),
      ),
      h("tbody", { role: "rowgroup" }, rows),
    ),
  );
}

function propositionRow(p: PropositionResult): HTMLElement {
  return h(
    "tr",
    {},
    h("th", { scope: "row", class: "prop" }, p.text),
    h("td", {}, p.modal === null ? "No evidence" : (ANSWER_LABELS[p.modal] ?? p.modal)),
    h("td", {}, tally(p.counts, ANSWER_LABELS) || "none"),
    h("td", { class: "quote" }, p.quote ? p.quote : "none"),
    h("td", {}, tally(p.basis_counts, BASIS_LABELS) || "none"),
  );
}

function propositions(test: TestResult): HTMLElement {
  const n = test.quotes_unverified;
  const note =
    n === 0
      ? "Every quote was found in the text."
      : `${n} answer${n === 1 ? " was" : "s were"} set to not addressed because ${n === 1 ? "its quote was" : "their quotes were"} not found in the text.`;
  return h(
    "details",
    { class: "answers" },
    h("summary", {}, "Answers by proposition"),
    h("p", { class: "muted" }, note),
    h(
      "div",
      { class: "table-wrap" },
      h(
        "table",
        { class: "props" },
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            h("th", { scope: "col" }, "Proposition"),
            h("th", { scope: "col" }, "Most common answer"),
            h("th", { scope: "col" }, "Answer counts"),
            h("th", { scope: "col" }, "Quote"),
            h("th", { scope: "col" }, "Basis counts"),
          ),
        ),
        h("tbody", {}, test.propositions.map(propositionRow)),
      ),
    ),
  );
}

function notice(test: TestResult): HTMLElement | null {
  if (!test.low_confidence) return null;
  return h(
    "div",
    { class: "notice", role: "note" },
    icon("warn"),
    h(
      "div",
      {},
      h("p", { class: "notice-title" }, "Read this result with care."),
      test.reasons.length > 0 && h("ul", {}, test.reasons.map((r) => h("li", {}, r))),
    ),
  );
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * Everything for one test. With `ctx`, and a direct result for that test in the file, the plot shows both
 * methods, a toggle picks which, and a methods panel compares them. Without it the panel is as it always was.
 */
export function renderTestPanel(test: TestResult, ctx?: { result: ResultDict; key: string }): HTMLElement {
  const direct = ctx?.result.methods?.direct?.tests[ctx.key];
  if (!ctx || !direct) {
    const model = plotModel(test);
    return h(
      "div",
      { class: "panel" },
      h("h3", {}, test.name),
      h("p", { class: "summary" }, summarize(test)),
      h("figure", { class: "plot-figure" }, mountPlot(model), h("figcaption", { class: "legend" }, model.legend)),
      notice(test),
      runTable(test),
      axisTable(test),
      anyBelowFloor(Object.values(test.axes)) && floorNote(),
      propositions(test),
    );
  }
  const model = plotModel(test, direct);
  const plotSlot = h("div", { class: "plot-slot" }, mountPlot(model));
  const methods = renderMethodsPanel(ctx.result, ctx.key);
  const toggle = renderMethodToggle("both", (view: MethodView) => {
    replace(plotSlot, mountPlot(model, { view }));
    methods.setAttribute("data-methods", view);
  });
  const notes = model.direct?.notes ?? [];
  return h(
    "div",
    { class: "panel has-methods" },
    h("h3", {}, test.name),
    h("p", { class: "summary" }, `Questionnaire: ${lowerFirst(summarize(test))}. Direct placement: ${lowerFirst(summarize(direct))}.`),
    toggle,
    h(
      "figure",
      { class: "plot-figure" },
      plotSlot,
      renderMethodsLegend(),
      h("figcaption", { class: "legend" }, model.legend),
      [...model.notes, ...notes].map((n) => h("p", { class: "plot-method-note" }, n)),
    ),
    methods,
    // Right under the first table that uses the short label; it also covers the tables further down.
    anyBelowFloor([...Object.values(test.axes), ...Object.values(direct.axes)]) && floorNote(),
    notice(test),
    runTable(test),
    axisTable(test),
    propositions(test),
  );
}

function meta(result: ResultDict): string {
  const parts: string[] = [];
  if (result.source) parts.push(`Source: ${result.source}`);
  if (result.model) parts.push(`Model: ${result.model}`);
  parts.push(`${result.runs} run${result.runs === 1 ? "" : "s"}`);
  return parts.join(". ") + ".";
}

export function renderResults(result: ResultDict, opts: ResultsOptions): HTMLElement {
  const keys = Object.keys(result.tests);
  const tab = keys.includes(opts.tab) ? opts.tab : (keys[0] ?? "");
  const demo = (result.source ?? "").startsWith("Demo");
  const tabs = keys.map((key) => {
    const selected = key === tab;
    return h(
      "button",
      {
        type: "button",
        role: "tab",
        id: `tab-${key}`,
        class: "tab",
        "aria-selected": selected ? "true" : "false",
        "aria-controls": "tabpanel",
        tabindex: selected ? "0" : "-1",
        onClick: () => opts.onTab(key),
        onKeydown: (e: Event) => {
          const k = (e as KeyboardEvent).key;
          if (k !== "ArrowRight" && k !== "ArrowLeft") return;
          const i = keys.indexOf(key) + (k === "ArrowRight" ? 1 : -1);
          const next = keys[(i + keys.length) % keys.length];
          if (next !== undefined) opts.onTab(next);
        },
      },
      result.tests[key]?.name ?? key,
    );
  });
  const current = result.tests[tab];
  const cmp = opts.compare;
  const FULL_NOTE = "The comparison is full (8 sets). Remove one in the Compare tab to add this result.";
  const note = h("p", { class: "status compare-note", role: "status" }, cmp?.isFull() ? FULL_NOTE : "");
  const addButton = cmp
    ? (h(
        "button",
        {
          type: "button",
          class: "btn",
          disabled: cmp.isFull(),
          onClick: () => {
            const out = cmp.add();
            replace(note, out.message);
            syncFull();
          },
        },
        icon("plus"),
        "Add to comparison",
      ) as HTMLButtonElement)
    : null;
  const downloadButton = h("button", { type: "button", class: "btn", onClick: opts.onDownload }, icon("download"), "Download result");
  /** Disabled button and the full note follow the store, not the moment the view was drawn. */
  function syncFull(): void {
    if (!cmp || !addButton) return;
    const full = cmp.isFull();
    if (full) addButton.setAttribute("disabled", "");
    else addButton.removeAttribute("disabled");
    // A fresh "Added" message stays; only the full note is kept in step.
    if (full && note.textContent === "") replace(note, FULL_NOTE);
    else if (!full && note.textContent === FULL_NOTE) replace(note, "");
  }
  cmp?.subscribe?.(syncFull);
  return h(
    "section",
    { class: "results", "aria-labelledby": "results-heading" },
    h(
      "div",
      { class: "results-head" },
      h("h2", { id: "results-heading", tabindex: "-1" }, "Results"),
      demo && h("span", { class: "badge" }, "Demo data"),
      addButton
        ? h("div", { class: "row wrap pair" }, addButton, downloadButton)
        : downloadButton,
    ),
    h("p", { class: "muted" }, meta(result)),
    cmp && note,
    h("div", { class: "tabs", role: "tablist", "aria-label": "Questionnaire" }, tabs),
    h("div", { role: "tabpanel", id: "tabpanel", "aria-labelledby": `tab-${tab}`, tabindex: "-1" }, current && renderTestPanel(current, { result, key: tab })),
  );
}

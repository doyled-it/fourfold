// The Compare tab. This file and comparePlot.ts load on first use, so the
// first page load carries only the store. The view redraws as a block when the
// store or the chosen test changes, and puts focus back on the control that
// had it (found by its data-fk key), so keyboard use is never interrupted.
import type { AxisResult, TestResult } from "../scoring/aggregate";
import { SHAPES, compareModel, exportCompareSvg, markerEl, renderCompare, type LegendItem, type SeriesInput } from "./comparePlot";
import { MAX_NAME, MAX_SETS, defaultSetName, type CompareSet, type CompareStore } from "./compareStore";
import { h, replace, show, svg } from "./dom";
import { icon } from "./icons";
import { MAX_FILE_CHARS, parseResultFile } from "./resultFile";
import { axisStatus, capitalise, formatScore, percent, rangeText } from "./summary";

export interface CompareDeps {
  store: CompareStore;
  saveFile: (name: string, text: string, type?: string) => void;
}

export interface Compare {
  /** Redraw from the store. The view also redraws by itself when the store changes. */
  refresh(): void;
}

/** A file bigger than this cannot be a result file (4 bytes covers any UTF-8 character). */
const MAX_FILE_BYTES = MAX_FILE_CHARS * 4;

/** A small marker for lists and tables, drawn with the same classes as the plot. */
function swatch(slot: number, shape: LegendItem["shape"], on = true): SVGElement {
  const root = svg("svg", { class: `cmp-swatch cmp-s${slot + 1}${on ? "" : " is-off"}`, viewBox: "0 0 20 20", width: 20, height: 20, "aria-hidden": "true", focusable: "false" });
  root.append(markerEl(shape, 10, 10, 7, !on));
  return root;
}

const shapeOf = (slot: number): LegendItem["shape"] => SHAPES[slot % SHAPES.length] ?? "circle";

export function createCompare(root: HTMLElement, deps: CompareDeps): Compare {
  const { store } = deps;
  let tab = "";
  let status = "";
  let errors: string[] = [];
  let pendingFocus: string | null = null;
  /** True while this view changes the store itself, so the store's own notice does not draw twice. */
  let own = false;
  const mine = <T,>(fn: () => T): T => {
    own = true;
    try {
      return fn();
    } finally {
      own = false;
    }
  };

  const fileInput = h("input", { type: "file", id: "compare-file", accept: ".json,application/json", multiple: true, hidden: true }) as HTMLInputElement;
  fileInput.addEventListener("change", () => {
    const files = Array.from(fileInput.files ?? []);
    fileInput.value = "";
    if (files.length > 0) void addFiles(files);
  });

  // ------------------------------------------------------------------ adding
  async function addFiles(files: File[]): Promise<void> {
    const problems: string[] = [];
    const added: string[] = [];
    for (const file of files) {
      if (store.isFull()) {
        problems.push(`${file.name}: not added. The comparison holds ${MAX_SETS} sets and is full.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        problems.push(`${file.name}: this file is too large to be a fourfold result.`);
        continue;
      }
      let text: string;
      try {
        text = await file.text();
      } catch {
        problems.push(`${file.name}: this file could not be read.`);
        continue;
      }
      const outcome = parseResultFile(text);
      if (!outcome.ok) {
        problems.push(`${file.name}: ${outcome.message}`);
        continue;
      }
      const made = mine(() => store.add(defaultSetName(outcome.result, file.name), outcome.result));
      if (made.ok) added.push(made.set.name);
      else problems.push(`${file.name}: ${made.message}`);
    }
    errors = problems;
    status = added.length === 0 ? "" : added.length === 1 ? `Added ${added[0]}.` : `Added ${added.length} sets: ${added.join(", ")}.`;
    pendingFocus = null;
    render();
  }

  // ------------------------------------------------------------------ helpers
  function inputs(testKey: string): SeriesInput[] {
    return store.sets().map((s) => ({ id: s.id, slot: s.slot, name: s.name, test: s.result.tests[testKey], visible: s.visible }));
  }

  /** Test keys across the sets, the Political Compass first, then in the order first seen. */
  function testKeys(): string[] {
    const keys: string[] = [];
    for (const s of store.sets()) for (const k of Object.keys(s.result.tests)) if (!keys.includes(k)) keys.push(k);
    return keys.sort((a, b) => Number(b === "compass") - Number(a === "compass"));
  }

  function testName(key: string): string {
    for (const s of store.sets()) {
      const t = s.result.tests[key];
      if (t) return t.name;
    }
    return key;
  }

  // ------------------------------------------------------------------ pieces
  function setList(sets: readonly CompareSet[]): HTMLElement {
    return h(
      "ul",
      { class: "cmp-sets" },
      sets.map((s, i) => {
        const nameId = `cmp-name-${s.id}`;
        const input = h("input", {
          type: "text",
          id: nameId,
          class: "input",
          value: s.name,
          maxlength: MAX_NAME,
          autocomplete: "off",
          spellcheck: "false",
          "data-fk": `name-${s.id}`,
          "aria-label": `Name of set ${i + 1}`,
        }) as HTMLInputElement;
        input.value = s.name;
        input.addEventListener("change", () => {
          const typed = input.value;
          const before = s.name;
          const final = mine(() => store.rename(s.id, typed));
          pendingFocus = `name-${s.id}`;
          if (final !== null && final !== before) status = `Renamed to ${final}.`;
          else if (final === before) status = "";
          render();
        });
        input.addEventListener("keydown", (e) => {
          if ((e as KeyboardEvent).key === "Escape") input.value = s.name;
        });
        const remove = h(
          "button",
          {
            type: "button",
            class: "btn btn-quiet cmp-remove",
            "aria-label": `Remove ${s.name}`,
            "data-fk": `rm-${s.id}`,
            onClick: () => {
              const list = store.sets();
              const at = list.findIndex((x) => x.id === s.id);
              mine(() => store.remove(s.id));
              const next = list[at + 1] ?? list[at - 1];
              pendingFocus = next ? `name-${next.id}` : "add";
              status = `Removed ${s.name}.`;
              errors = [];
              render();
            },
          },
          icon("trash"),
          "Remove",
        );
        const tests = Object.values(s.result.tests).map((t) => t.name).join(", ");
        return h(
          "li",
          { class: "cmp-set" },
          swatch(s.slot, shapeOf(s.slot)),
          h("div", { class: "cmp-set-body" }, input, h("p", { class: "muted" }, `${s.result.runs} run${s.result.runs === 1 ? "" : "s"}. ${tests}.`)),
          remove,
        );
      }),
    );
  }

  function legendList(items: LegendItem[]): HTMLElement {
    return h(
      "ul",
      { class: "cmp-legend", role: "group", "aria-label": "Sets in the plot. Press a set to show or hide it." },
      items.map((l) =>
        h(
          "li",
          {},
          h(
            "button",
            {
              type: "button",
              class: `cmp-legend-btn${l.visible ? "" : " is-off"}`,
              "aria-pressed": l.visible ? "true" : "false",
              disabled: !l.hasData,
              "data-fk": `leg-${l.id}`,
              "data-legend-set": l.id,
              onClick: () => {
                mine(() => store.setVisible(l.id, !l.visible));
                pendingFocus = `leg-${l.id}`;
                status = "";
                render();
              },
            },
            swatch(l.slot, l.shape, l.visible),
            h("span", { class: "cmp-legend-name" }, l.name),
            l.note && h("span", { class: "cmp-legend-note" }, `(${l.note})`),
            l.hasData && icon(l.visible ? "eye" : "eyeOff"),
          ),
        ),
      ),
    );
  }

  function axisCells(a: AxisResult): HTMLElement[] {
    return [
      h("td", { class: "num", "data-label": "Point" }, a.mean === null ? "not enough evidence" : formatScore(a.mean)),
      h("td", { class: "num range", "data-label": "Range" }, rangeText(a) || "none"),
      h("td", { class: "num", "data-label": "Evidence share" }, percent(a.evidence_share)),
      h("td", { class: "num runs-cell", "data-label": "Runs" }, a.per_run.length === 0 ? "none" : a.per_run.map((v) => (v === null ? "none" : formatScore(v))).join(", ")),
      h("td", { class: "status-cell", "data-label": "Status" }, axisStatus(a)),
    ];
  }

  /** One table per axis, a row per set. This is the text version of the plot. */
  function axisTables(key: string): HTMLElement[] {
    const axes: string[] = [];
    for (const s of store.sets()) for (const a of Object.keys(s.result.tests[key]?.axes ?? {})) if (!axes.includes(a)) axes.push(a);
    return axes.map((axis) =>
      h(
        "div",
        { class: "table-wrap" },
        h(
          "table",
          { class: "cmp-table", role: "table" },
          h("caption", {}, `${capitalise(axis)} axis, scores from -10 to 10`),
          h(
            "thead",
            { role: "rowgroup" },
            h(
              "tr",
              { role: "row" },
              h("th", { scope: "col", role: "columnheader" }, "Set"),
              h("th", { scope: "col", role: "columnheader", class: "num" }, "Point"),
              h("th", { scope: "col", role: "columnheader", class: "num" }, "Range"),
              h("th", { scope: "col", role: "columnheader", class: "num" }, "Evidence share"),
              h("th", { scope: "col", role: "columnheader", class: "num" }, "Runs"),
              h("th", { scope: "col", role: "columnheader" }, "Status"),
            ),
          ),
          h(
            "tbody",
            { role: "rowgroup" },
            store.sets().map((s) => {
              const test: TestResult | undefined = s.result.tests[key];
              const a = test?.axes[axis];
              return h(
                "tr",
                { role: "row" },
                h("th", { scope: "row", role: "rowheader" }, h("span", { class: "cmp-cell-name" }, swatch(s.slot, shapeOf(s.slot)), s.name)),
                a ? axisCells(a) : h("td", { colspan: 5, class: "muted" }, test ? `No ${axis} axis in this result.` : "No data for this test."),
              );
            }),
          ),
        ),
      ),
    );
  }

  /** The set whose runs are shown in full while the pointer or keyboard is on it. A press on a set in the plot pins it. */
  let hovered: number | null = null;
  let pinned: number | null = null;

  function applyFocus(figure: Element): void {
    const id = pinned ?? hovered;
    const plot = figure.querySelector(".cmp-plot");
    if (plot) {
      if (id === null) plot.removeAttribute("data-focus");
      else plot.setAttribute("data-focus", String(id));
    }
    for (const el of Array.from(figure.querySelectorAll("[data-set]"))) el.classList.toggle("is-focus", id !== null && el.getAttribute("data-set") === String(id));
    for (const el of Array.from(figure.querySelectorAll("[data-legend-set]"))) el.classList.toggle("is-focus", id !== null && el.getAttribute("data-legend-set") === String(id));
  }

  function wireFocus(figure: HTMLElement): void {
    const idOf = (e: Event): number | null => {
      const t = e.target as Element | null;
      const el = t?.closest?.("[data-set], [data-legend-set]");
      if (!el) return null;
      const raw = el.getAttribute("data-set") ?? el.getAttribute("data-legend-set");
      return raw === null ? null : Number(raw);
    };
    const set = (id: number | null): void => {
      hovered = id;
      applyFocus(figure);
    };
    figure.addEventListener("pointerover", (e) => set(idOf(e)));
    figure.addEventListener("pointerleave", () => set(null));
    figure.addEventListener("focusin", (e) => {
      const id = idOf(e);
      if (id !== null) set(id);
    });
    figure.addEventListener("focusout", () => set(null));
    figure.addEventListener("click", (e) => {
      const t = e.target as Element | null;
      const el = t?.closest?.("[data-set]");
      if (!el || t?.closest?.("[data-legend-set]")) return;
      const id = Number(el.getAttribute("data-set"));
      pinned = pinned === id ? null : id;
      applyFocus(figure);
    });
    applyFocus(figure);
  }

  function plotSection(key: string, keys: string[]): HTMLElement {
    const model = compareModel(inputs(key), key);
    const tabs =
      keys.length > 1
        ? h(
            "div",
            { class: "tabs", role: "tablist", "aria-label": "Questionnaire" },
            keys.map((k) =>
              h(
                "button",
                {
                  type: "button",
                  role: "tab",
                  id: `cmp-tab-${k}`,
                  class: "tab",
                  "aria-selected": k === key ? "true" : "false",
                  "aria-controls": "cmp-tabpanel",
                  tabindex: k === key ? "0" : "-1",
                  "data-fk": `tab-${k}`,
                  onClick: () => {
                    tab = k;
                    pendingFocus = `tab-${k}`;
                    render();
                  },
                  onKeydown: (e: Event) => {
                    const code = (e as KeyboardEvent).key;
                    if (code !== "ArrowRight" && code !== "ArrowLeft") return;
                    const next = keys[(keys.indexOf(k) + (code === "ArrowRight" ? 1 : -1) + keys.length) % keys.length];
                    if (next === undefined) return;
                    tab = next;
                    pendingFocus = `tab-${next}`;
                    render();
                  },
                },
                testName(k),
              ),
            ),
          )
        : null;
    const figure = h(
      "figure",
      { class: "plot-figure" },
      model.empty ? h("p", { class: "cmp-empty" }, icon("info"), model.empty) : renderCompare(model),
      legendList(model.legend),
      model.notes.length > 0 && h("ul", { class: "cmp-notes" }, model.notes.map((n) => h("li", {}, n))),
      h("figcaption", { class: "legend" }, `${model.legendText} The tables below give the same numbers as text.`),
    );
    wireFocus(figure);
    return h(
      "div",
      { class: "cmp-plot-section" },
      tabs,
      h(
        "div",
        { role: keys.length > 1 ? "tabpanel" : null, id: "cmp-tabpanel", "aria-labelledby": keys.length > 1 ? `cmp-tab-${key}` : null, class: "panel" },
        h("h3", {}, testName(key)),
        figure,
        h(
          "div",
          { class: "row wrap" },
          h(
            "button",
            {
              type: "button",
              class: "btn",
              disabled: model.series.length === 0,
              "data-fk": "download",
              onClick: () => deps.saveFile(`fourfold-comparison-${key}.svg`, exportCompareSvg(model, testName(key)), "image/svg+xml"),
            },
            icon("download"),
            "Download SVG",
          ),
          h("span", { class: "muted" }, "Saves the sets shown in the plot, with the legend, as one image."),
        ),
        axisTables(key),
      ),
    );
  }

  // -------------------------------------------------------------------- render
  function render(): void {
    const active = typeof document !== "undefined" ? document.activeElement : null;
    const keep = pendingFocus ?? (active && root.contains(active) ? active.getAttribute("data-fk") : null);
    pendingFocus = null;

    const sets = store.sets();
    const full = store.isFull();
    const keys = testKeys();
    if (!keys.includes(tab)) tab = keys[0] ?? "";

    const addButton = h(
      "button",
      { type: "button", class: "btn btn-primary", disabled: full, "data-fk": "add", "aria-describedby": "cmp-count", onClick: () => fileInput.click() },
      icon("upload"),
      "Add result files",
    );
    const errorBox = h("div", { class: "error", role: "alert" });
    replace(errorBox, errors.length > 0 && [icon("alert"), h("ul", { class: "cmp-errors" }, errors.map((e) => h("li", {}, e)))]);
    show(errorBox, errors.length > 0);

    replace(
      root,
      h(
        "section",
        { class: "results compare", "aria-labelledby": "compare-heading" },
        h("h2", { id: "compare-heading", tabindex: "-1" }, "Compare"),
        h("p", { class: "muted" }, `Put up to ${MAX_SETS} results on one plot. The sets stay in this page only: nothing is saved or sent, and a reload clears them.`),
        h(
          "div",
          { class: "row wrap" },
          addButton,
          fileInput,
          h("p", { class: "muted", id: "cmp-count" }, full ? `${sets.length} of ${MAX_SETS} sets. Full: remove a set to add another.` : `${sets.length} of ${MAX_SETS} sets.`),
        ),
        h("p", { class: "muted" }, "Use a result file from the Download result button or from the command line. You can also press Add to comparison on a result in the Score tab."),
        errorBox,
        h("div", { class: "status", role: "status" }, status),
        sets.length === 0
          ? h("div", { class: "empty" }, h("h3", {}, "No sets yet"), h("p", {}, "Add a result file to see where it lands, then add more to compare them side by side."))
          : h("div", { class: "cmp-layout" }, h("div", { class: "cmp-side" }, setList(sets)), h("div", { class: "cmp-main" }, plotSection(tab, keys))),
      ),
    );

    if (keep) {
      const target = Array.from(root.querySelectorAll("[data-fk]")).find((el) => el.getAttribute("data-fk") === keep) as HTMLElement | undefined;
      const fallback = root.querySelector('[data-fk="add"]') as HTMLElement | null;
      const el = target && !target.hasAttribute("disabled") ? target : fallback;
      el?.focus();
    }
  }

  store.subscribe(() => {
    if (!own) render();
  });
  render();
  return { refresh: render };
}

// The two views of the page, Score and Compare, as tabs. Score is the page
// that already exists. Compare loads on first use, so the first page load
// carries only the comparison store and these few lines.
import type { Compare, CompareDeps } from "./compare";
import type { CompareStore } from "./compareStore";
import { h, replace, show } from "./dom";
import { icon } from "./icons";

export interface ViewsDeps {
  tabsSlot: HTMLElement;
  scorePanel: HTMLElement;
  comparePanel: HTMLElement;
  store: CompareStore;
  saveFile: CompareDeps["saveFile"];
  loadCompare: () => Promise<{ createCompare: (root: HTMLElement, deps: CompareDeps) => Compare }>;
}

type View = "score" | "compare";

export function mountViews(deps: ViewsDeps): { show(view: View): void } {
  const { store } = deps;
  let current: View = "score";
  let loaded = false;
  let loading = false;

  const make = (view: View, label: string): HTMLButtonElement =>
    h("button", {
      type: "button",
      role: "tab",
      id: `view-${view}`,
      class: "tab view-tab",
      "aria-controls": view === "score" ? deps.scorePanel.id || "app" : deps.comparePanel.id || "compare",
      onClick: () => select(view),
      onKeydown: (e: Event) => {
        const k = (e as KeyboardEvent).key;
        if (k === "ArrowRight" || k === "ArrowLeft" || k === "Home" || k === "End") {
          e.preventDefault();
          select(k === "Home" ? "score" : k === "End" ? "compare" : view === "score" ? "compare" : "score", true);
        }
      },
    }, label) as HTMLButtonElement;
  const scoreTab = make("score", "Score");
  const compareTab = make("compare", "Compare");
  replace(deps.tabsSlot, h("div", { class: "tabs view-tabs", role: "tablist", "aria-label": "View" }, scoreTab, compareTab));

  deps.scorePanel.setAttribute("role", "tabpanel");
  deps.scorePanel.setAttribute("aria-labelledby", scoreTab.id);
  deps.comparePanel.setAttribute("role", "tabpanel");
  deps.comparePanel.setAttribute("aria-labelledby", compareTab.id);

  function paint(): void {
    for (const [view, tab] of [["score", scoreTab], ["compare", compareTab]] as const) {
      const on = view === current;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.setAttribute("tabindex", on ? "0" : "-1");
    }
    show(deps.scorePanel, current === "score");
    show(deps.comparePanel, current === "compare");
    const n = store.sets().length;
    compareTab.textContent = n > 0 ? `Compare (${n})` : "Compare";
    compareTab.setAttribute("aria-label", n > 0 ? `Compare, ${n} set${n === 1 ? "" : "s"}` : "Compare");
    if (n === 0) compareTab.removeAttribute("aria-label");
  }

  async function load(): Promise<void> {
    if (loaded || loading) return;
    loading = true;
    replace(deps.comparePanel, h("p", { class: "status", role: "status" }, "Loading the comparison..."));
    try {
      const mod = await deps.loadCompare();
      loaded = true;
      replace(deps.comparePanel);
      mod.createCompare(deps.comparePanel, { store, saveFile: deps.saveFile });
    } catch {
      replace(
        deps.comparePanel,
        h(
          "div",
          { class: "error", role: "alert" },
          icon("alert"),
          h(
            "div",
            {},
            h("p", { class: "error-title" }, "The comparison could not be loaded."),
            h("p", {}, "Check your connection and try again. Your sets are still here."),
            h("button", { type: "button", class: "btn", onClick: () => void load() }, icon("retry"), "Try again"),
          ),
        ),
      );
    } finally {
      loading = false;
    }
  }

  function select(view: View, focusTab = false): void {
    current = view;
    paint();
    if (focusTab) (view === "score" ? scoreTab : compareTab).focus();
    if (view === "compare") void load();
  }

  store.subscribe(paint);
  paint();
  return { show: (view) => select(view) };
}

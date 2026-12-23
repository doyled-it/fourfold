// The methods panel: how the questionnaire and direct placement compare on one test.
// `agreementFor` is the model (pure, built on scoring/agreement.ts, which is golden-pinned).
import type { AxisResult, ResultDict } from "../scoring/aggregate";
import { SAME_MODEL_NOTE, axisAgreement, comparable, quadrantName, quadrantSentence, type AgreementState } from "../scoring/agreement";
import { data } from "../scoring/data";
import type { DirectAxis, DirectSample } from "../scoring/direct";
import { hasPoint } from "../scoring/point";
import { passages } from "./directPlot";
import { h, svg } from "./dom";
import { belowFloor, cellClass, floorContent } from "./floorCell";
import { icon, type IconName } from "./icons";
import { methodMarker } from "./methodMarker";
import { capitalise, formatScore, percent, rangeText } from "./summary";

export type MethodView = "both" | "questionnaire" | "direct";

export interface Agreement {
  axes: Record<string, AgreementState>;
  /** The quadrant both methods name, or null when they differ or a method has no usable score. */
  quadrant: string | null;
  sentence: string;
  note: string;
}

export function agreementFor(result: ResultDict, testKey: string): Agreement | null {
  const q = result.tests[testKey];
  const d = result.methods?.direct?.tests[testKey];
  if (!q || !d) return null;
  const minGap = data.direct.agreement.min_gap;
  const axes: Record<string, AgreementState> = {};
  for (const [name, qa] of Object.entries(q.axes)) {
    const da = d.axes[name];
    const qp = comparable(qa);
    const dp = da ? comparable(da) : { mean: null, range: null };
    axes[name] = axisAgreement(qp.mean, qp.range, dp.mean, dp.range, minGap);
  }
  // A hidden axis has no point, so it cannot name a quadrant.
  const meanOf = (a: { mean: number | null; not_enough_evidence: boolean } | undefined): number | null => (a && hasPoint(a) ? a.mean : null);
  const qq = quadrantName(meanOf(q.axes["economic"]), meanOf(q.axes["social"]));
  const dq = quadrantName(meanOf(d.axes["economic"]), meanOf(d.axes["social"]));
  return { axes, quadrant: qq !== null && qq === dq ? qq : null, sentence: quadrantSentence(qq, dq), note: SAME_MODEL_NOTE };
}

// ------------------------------------------------------------------ panel

export const VERDICT: Record<AgreementState, { text: string; icon: IconName }> = {
  agree: { text: "Agree", icon: "ok" },
  mixed: { text: "Mixed", icon: "mixed" },
  disagree: { text: "Disagree", icon: "disagree" },
  not_compared: { text: "Not compared", icon: "notCompared" },
};

const sideOf = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0);
const overlaps = (a: readonly number[], b: readonly number[]): boolean => (a[0] ?? 0) <= (b[1] ?? 0) && (b[0] ?? 0) <= (a[1] ?? 0);

/** One line that says why an axis got its verdict. The verdict itself always comes from `axisAgreement`. */
export function agreementReason(q: AxisResult, d: DirectAxis | undefined, state: AgreementState): string {
  if (state === "not_compared" || !hasPoint(q) || q.mean === null || q.range === null || !d || !hasPoint(d) || d.mean === null || d.range === null) {
    return "One method has no point on this axis.";
  }
  const sq = sideOf(q.mean);
  const sd = sideOf(d.mean);
  if (sq === 0 || sd === 0) return "A score of exactly zero has no side.";
  const overlap = overlaps(q.range, d.range);
  if (sq === sd) return overlap ? "Same side, ranges overlap." : "Same side, ranges do not overlap.";
  const gap = data.direct.agreement.min_gap;
  if (state === "disagree") return overlap ? `Opposite sides, ${gap} points or more apart.` : "Opposite sides, ranges do not overlap.";
  return `Opposite sides, ranges overlap and are under ${gap} points apart.`;
}

const axesText = (names: string[]): string => `${names.join(" and ")} ${names.length === 1 ? "axis" : "axes"}`;

function differLine(axes: Record<string, AgreementState>): string | null {
  const bad = Object.entries(axes).filter(([, s]) => s === "disagree").map(([n]) => n);
  const mixed = Object.entries(axes).filter(([, s]) => s === "mixed").map(([n]) => n);
  if (bad.length === 0 && mixed.length === 0) return null;
  const parts: string[] = [];
  if (bad.length > 0) parts.push(`The methods read this text differently on the ${axesText(bad)}.`);
  if (mixed.length > 0) parts.push(`The methods do not fully line up on the ${axesText(mixed)}.`);
  parts.push("The questionnaire's reasons and direct placement's most extreme sentences show where.");
  return parts.join(" ");
}

function scoreCell(label: string, mean: number | null, range: AxisResult["range"], evidence: string, below = false): HTMLElement {
  return h(
    "td",
    { class: cellClass("method-cell", below), "data-label": label },
    mean === null ? h("strong", { class: "score" }, "not enough evidence") : h("strong", { class: "score" }, floorContent(formatScore(mean), below)),
    " ",
    range !== null && mean !== null && !below && h("span", { class: "cell-line" }, `range ${rangeText({ mean, range, not_enough_evidence: false })}`),
    " ",
    h("span", { class: "cell-line" }, evidence),
  );
}

function questionnaireCell(name: string, a: AxisResult): HTMLElement {
  const evidence = `evidence ${percent(a.evidence_share)}${a.thin && hasPoint(a) ? ", thin" : ""}`;
  return scoreCell(capitalise(name), a.mean, a.range, evidence, belowFloor(a));
}

function directCell(name: string, a: DirectAxis | undefined): HTMLElement {
  if (!a) return scoreCell(capitalise(name), null, null, "no direct result");
  return scoreCell(capitalise(name), a.mean, a.range, `${passages(a)}${a.thin && hasPoint(a) ? ", thin" : ""}`, belowFloor(a));
}

interface Extreme {
  kind: "highest" | "lowest";
  text: string;
  score: number;
}

/** The highest and lowest sentences for one axis, on the axis scale. At most `extreme` each side, never the same sentence twice. */
function extremes(samples: readonly DirectSample[], prompt: string, sign: number): Extreme[] {
  const spec = data.direct;
  const rows = samples
    .filter((s) => s.prompt === prompt)
    .map((s) => ({ text: s.text, score: (sign * (s.score - spec.scale.centre)) / spec.scale.divisor }))
    .sort((a, b) => b.score - a.score);
  const k = Math.min(spec.samples.extreme, Math.floor(rows.length / 2));
  return [
    ...rows.slice(0, k).map((r): Extreme => ({ kind: "highest", ...r })),
    ...rows.slice(rows.length - k).reverse().map((r): Extreme => ({ kind: "lowest", ...r })),
  ];
}

function sentences(result: ResultDict, testKey: string): HTMLElement {
  const block = result.methods?.direct;
  const specAxes = data.direct.axes[testKey] ?? {};
  const groups = Object.entries(specAxes).flatMap(([axis, spec]) => {
    const rows = extremes(block?.samples ?? [], spec.prompt, spec.sign);
    if (rows.length === 0) return [];
    return [
      h("h4", {}, `${capitalise(axis)} axis`),
      h(
        "div",
        { class: "table-wrap" },
        h(
          "table",
          { class: "extreme-table" },
          h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Kind"), h("th", { scope: "col" }, "Sentence"), h("th", { scope: "col", class: "num" }, "Score"))),
          h(
            "tbody",
            {},
            rows.map((r) => h("tr", {}, h("td", {}, r.kind), h("td", { class: "sentence" }, r.text), h("td", { class: "num" }, formatScore(r.score)))),
          ),
        ),
      ),
    ];
  });
  return h(
    "details",
    { class: "extreme" },
    h("summary", {}, "Most extreme sentences"),
    groups.length > 0
      ? [h("p", { class: "muted" }, "The highest and lowest scored sentences on each axis, on the -10 to 10 scale."), groups]
      : h("p", { class: "muted" }, "This result file has no saved sentences."),
  );
}

/** The methods panel for one test: a table of both methods, a verdict per axis, the quadrant sentence and the extreme sentences. */
export function renderMethodsPanel(result: ResultDict, testKey: string, view: MethodView = "both"): HTMLElement {
  const agreement = agreementFor(result, testKey);
  const q = result.tests[testKey];
  const d = result.methods?.direct?.tests[testKey];
  if (!agreement || !q || !d) return h("section", { class: "methods-panel" });
  const names = Object.keys(q.axes);
  const differ = differLine(agreement.axes);
  return h(
    "section",
    { class: "methods-panel", "data-methods": view, "aria-labelledby": `methods-h-${testKey}` },
    h("h3", { id: `methods-h-${testKey}` }, "Methods: questionnaire and direct placement"),
    h(
      "div",
      { class: "table-wrap" },
      h(
        "table",
        { class: "methods-table", role: "table" },
        h("caption", {}, `${q.name}: scores from -10 to 10`),
        h(
          "thead",
          { role: "rowgroup" },
          h("tr", { role: "row" }, h("th", { scope: "col", role: "columnheader" }, "Method"), names.map((n) => h("th", { scope: "col", role: "columnheader" }, capitalise(n)))),
        ),
        h(
          "tbody",
          { role: "rowgroup" },
          h("tr", { role: "row", "data-method": "questionnaire" }, h("th", { scope: "row", role: "rowheader" }, "Questionnaire"), names.map((n) => questionnaireCell(n, q.axes[n] as AxisResult))),
          h("tr", { role: "row", "data-method": "direct" }, h("th", { scope: "row", role: "rowheader" }, "Direct placement"), names.map((n) => directCell(n, d.axes[n]))),
          h(
            "tr",
            { role: "row", class: "agreement-row" },
            h("th", { scope: "row", role: "rowheader" }, "Agreement"),
            names.map((n) => {
              const state = agreement.axes[n] ?? "not_compared";
              const v = VERDICT[state];
              return h(
                "td",
                { "data-label": capitalise(n) },
                h("span", { class: `verdict verdict-${state}`, "data-verdict": state }, icon(v.icon), v.text),
                " ",
                h("span", { class: "verdict-reason" }, agreementReason(q.axes[n] as AxisResult, d.axes[n], state)),
              );
            }),
          ),
        ),
      ),
    ),
    h("p", { class: "quadrant-sentence" }, agreement.sentence),
    differ !== null && h("p", { class: "methods-differ methods-aside" }, icon("info"), h("span", {}, differ)),
    sentences(result, testKey),
    h("p", { class: "methods-note methods-aside" }, icon("info"), h("span", {}, agreement.note)),
  );
}

let toggleCount = 0;

/** Both, Questionnaire, Direct. Radio semantics and keyboard come from native radio inputs. */
export function renderMethodToggle(view: MethodView, onChange: (view: MethodView) => void): HTMLElement {
  const name = `methods-view-${++toggleCount}`;
  const choices: [MethodView, string][] = [
    ["both", "Both"],
    ["questionnaire", "Questionnaire"],
    ["direct", "Direct"],
  ];
  const radios = choices.map(([value, label]) => {
    const id = `${name}-${value}`;
    const input = h("input", { type: "radio", name, value, id, class: "seg-input", checked: value === view }) as HTMLInputElement;
    input.addEventListener("change", () => {
      if (input.checked) onChange(value);
    });
    return [input, h("label", { class: "seg-label", for: id }, label)];
  });
  return h(
    "div",
    { class: "methods-ctl" },
    h("span", { class: "methods-label", "aria-hidden": "true" }, "Methods"),
    h("fieldset", { class: "seg methods-seg" }, h("legend", { class: "visually-hidden" }, "Methods"), radios),
  );
}

function glyph(...parts: SVGElement[]): SVGElement {
  return svg("svg", { class: "glyph plot-solo", width: 24, height: 20, viewBox: "0 0 24 20", "aria-hidden": "true", focusable: "false" }, ...parts);
}

/** The key under the plot: a glyph and a phrase for the solid marker, the cut-out marker and the connector. */
export function renderMethodsLegend(): HTMLElement {
  return h(
    "ul",
    { class: "legend-methods" },
    h("li", {}, glyph(methodMarker("circle", 12, 10, 7, "questionnaire")), h("span", {}, "Questionnaire: solid marker")),
    h("li", {}, glyph(methodMarker("circle", 12, 10, 7, "direct")), h("span", {}, "Direct placement: marker with a cut-out centre")),
    h("li", {}, glyph(svg("line", { class: "method-connector", x1: 1, y1: 10, x2: 23, y2: 10 })), h("span", {}, "A line joins the two results for one text")),
  );
}

/** One set's agreement in the compare view: a verdict per axis with icon and text, then the quadrant sentence. */
export function renderAgreementLine(name: Node | string, agreement: Agreement): HTMLElement {
  return h(
    "li",
    { class: "agreement-set" },
    h("strong", { class: "agreement-name" }, name),
    h(
      "ul",
      { class: "agreement-axes" },
      Object.entries(agreement.axes).map(([axis, state]) =>
        h("li", {}, `${capitalise(axis)} axis: `, h("span", { class: `verdict verdict-${state}`, "data-verdict": state }, icon(VERDICT[state].icon), VERDICT[state].text)),
      ),
    ),
    h("p", { class: "quadrant-sentence" }, agreement.sentence),
  );
}

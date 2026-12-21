// Light and dark theme. The toggle shows only the symbol of the current theme
// (sun in light mode, moon in dark mode) and carries an aria-label and a title
// naming the theme it will switch to. It repaints whenever the resolved theme changes (a click, the system
// setting, or the data-theme attribute being set from elsewhere).
import { h } from "./dom";
import { icon } from "./icons";

export type Theme = "light" | "dark";

/** An explicit data-theme wins; otherwise the system preference decides. */
export function resolveTheme(attribute: string | null, systemDark: boolean): Theme {
  if (attribute === "dark" || attribute === "light") return attribute;
  return systemDark ? "dark" : "light";
}

export function nextTheme(current: Theme): Theme {
  return current === "dark" ? "light" : "dark";
}

export function themeLabel(current: Theme): { label: string; icon: "sun" | "moon" } {
  return { icon: current === "dark" ? "moon" : "sun", label: `Switch to ${nextTheme(current)} theme` };
}

export function themeToggle(): HTMLElement {
  const root = document.documentElement;
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  const current = (): Theme => resolveTheme(root.getAttribute("data-theme"), query.matches);
  const button = h("button", { type: "button", class: "btn btn-quiet theme-toggle" });
  const paint = (): void => {
    const label = themeLabel(current());
    button.replaceChildren(icon(label.icon));
    button.setAttribute("aria-label", label.label);
    button.setAttribute("title", label.label);
  };
  button.addEventListener("click", () => {
    root.setAttribute("data-theme", nextTheme(current()));
  });
  query.addEventListener("change", paint);
  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  paint();
  return button;
}

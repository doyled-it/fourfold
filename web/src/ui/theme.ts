// Light and dark theme. The toggle is labelled by the theme it will switch to,
// and it repaints whenever the resolved theme changes (a click, the system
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

export function themeLabel(current: Theme): { text: string; icon: "sun" | "moon" } {
  return current === "dark" ? { text: "Light theme", icon: "sun" } : { text: "Dark theme", icon: "moon" };
}

export function themeToggle(): HTMLElement {
  const root = document.documentElement;
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  const current = (): Theme => resolveTheme(root.getAttribute("data-theme"), query.matches);
  const button = h("button", { type: "button", class: "btn btn-quiet theme-toggle" });
  const paint = (): void => {
    const label = themeLabel(current());
    button.replaceChildren(icon(label.icon), label.text);
    button.setAttribute("aria-label", `Switch to ${nextTheme(current())} theme`);
  };
  button.addEventListener("click", () => {
    root.setAttribute("data-theme", nextTheme(current()));
  });
  query.addEventListener("change", paint);
  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  paint();
  return button;
}

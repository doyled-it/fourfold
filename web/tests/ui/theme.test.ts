import { describe, expect, it } from "vitest";
import { nextTheme, resolveTheme, themeLabel } from "../../src/ui/theme";

describe("theme", () => {
  it("resolves an explicit choice before the system preference", () => {
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });
  it("falls back to the system preference", () => {
    expect(resolveTheme(null, true)).toBe("dark");
    expect(resolveTheme(null, false)).toBe("light");
    expect(resolveTheme("auto", true)).toBe("dark");
  });
  it("switches to the other theme", () => {
    expect(nextTheme("dark")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
  });
  it("shows only the current theme's symbol and names the switch in its label", () => {
    expect(themeLabel("light")).toEqual({ icon: "sun", label: "Switch to dark theme" });
    expect(themeLabel("dark")).toEqual({ icon: "moon", label: "Switch to light theme" });
  });
});

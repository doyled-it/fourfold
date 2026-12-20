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
  it("labels the button by what it will switch to", () => {
    expect(themeLabel("dark")).toEqual({ text: "Light theme", icon: "sun" });
    expect(themeLabel("light")).toEqual({ text: "Dark theme", icon: "moon" });
  });
});

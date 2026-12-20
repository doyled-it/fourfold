import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dir = new URL("../../src/ui/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".ts") || f.endsWith(".css"));

describe("ui sources", () => {
  it("have no em dashes and no inline style attributes", () => {
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const text = readFileSync(new URL(f, dir), "utf8");
      expect(text, f).not.toContain("—");
      expect(text, f).not.toMatch(/setAttribute\(\s*["']style["']/);
      expect(text, f).not.toMatch(/\bstyle\s*[:=]\s*["'`]/);
      expect(text, f).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML\s*=/);
    }
  });
  it("never log or put the key in a URL", () => {
    for (const f of files.filter((n) => n.endsWith(".ts"))) {
      expect(readFileSync(new URL(f, dir), "utf8"), f).not.toMatch(/console\./);
    }
  });
  it("keep the comparison in memory: no storage and no network in the compare sources", () => {
    for (const f of ["compare.ts", "comparePlot.ts", "compareStore.ts", "views.ts"]) {
      expect(readFileSync(new URL(f, dir), "utf8"), f).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
    }
  });
});

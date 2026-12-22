import { extractFile, extractUrl } from "../extract";
import { checkKey } from "../providers/keycheck";
import { createAsk } from "../providers/ask";
import { createKeyStore } from "../providers/storage";
import { scoreDirect } from "../scoring/directRun";
import { scoreDocument } from "../scoring/run";
import { createApp } from "./app";
import { createCompareStore } from "./compareStore";
import { h } from "./dom";
import { themeToggle } from "./theme";
import { mountViews } from "./views";

function saveFile(name: string, text: string, type = "application/json"): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = h("a", { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function loadExample(): Promise<string> {
  const response = await fetch("example.json", { cache: "no-store" });
  if (!response.ok) throw new Error(`example.json: HTTP ${response.status}`);
  return response.text();
}

const mount = document.getElementById("app");
const comparePanel = document.getElementById("compare");
const tabsSlot = document.getElementById("views-slot");
if (mount) {
  const compareStore = createCompareStore();
  createApp(mount, {
    store: createKeyStore(),
    extractFile,
    extractUrl,
    scoreDocument,
    scoreDirect,
    createAsk,
    checkKey,
    loadExample,
    saveFile,
    compare: compareStore,
  });
  if (comparePanel && tabsSlot) {
    // The compare view and its plot code load the first time the tab opens.
    mountViews({ tabsSlot, scorePanel: mount, comparePanel, store: compareStore, saveFile, loadCompare: () => import("./compare") });
  }
  document.getElementById("theme-slot")?.append(themeToggle());
}

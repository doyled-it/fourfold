import { extractFile, extractUrl } from "../extract";
import { checkKey } from "../providers/keycheck";
import { createAsk } from "../providers/ask";
import { createKeyStore } from "../providers/storage";
import { scoreDocument } from "../scoring/run";
import { createApp } from "./app";
import { h } from "./dom";
import { themeToggle } from "./theme";

function saveFile(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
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
if (mount) {
  createApp(mount, {
    store: createKeyStore(),
    extractFile,
    extractUrl,
    scoreDocument,
    createAsk,
    checkKey,
    loadExample,
    saveFile,
  });
  document.getElementById("theme-slot")?.append(themeToggle());
}

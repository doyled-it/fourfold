// Read and write result files. The page reads the CLI's schema 2 object and
// writes the same shape back, so a download works with the command line tools.
import type { ResultDict } from "../scoring/aggregate";
import { SCHEMA_VERSION } from "../scoring/aggregate";

export type ParseOutcome = { ok: true; result: ResultDict } | { ok: false; message: string };

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const isNumOrNull = (v: unknown): boolean => v === null || (typeof v === "number" && Number.isFinite(v));

function axisOk(a: unknown): boolean {
  if (!isObject(a)) return false;
  const range = a["range"];
  return (
    isNumOrNull(a["mean"]) &&
    isNumOrNull(a["spread"]) &&
    typeof a["evidence_share"] === "number" &&
    Array.isArray(a["per_run"]) &&
    (a["per_run"] as unknown[]).every(isNumOrNull) &&
    (range === null || (Array.isArray(range) && range.length === 2 && range.every(isNumOrNull))) &&
    typeof a["thin"] === "boolean" &&
    typeof a["not_enough_evidence"] === "boolean"
  );
}

function testOk(t: unknown): boolean {
  if (!isObject(t) || typeof t["name"] !== "string" || !isObject(t["axes"])) return false;
  if (!Array.isArray(t["propositions"]) || !Array.isArray(t["reasons"])) return false;
  const axes = Object.values(t["axes"]);
  return axes.length > 0 && axes.every(axisOk);
}

export function parseResultFile(text: string): ParseOutcome {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, message: "This file is not valid JSON, so it cannot be a fourfold result." };
  }
  const first = Array.isArray(value) ? value[0] : value;
  if (!isObject(first) || !("schema" in first)) {
    return { ok: false, message: "This is not a fourfold result file. It has no schema field." };
  }
  if (first["schema"] !== SCHEMA_VERSION) {
    return {
      ok: false,
      message: `This file uses result schema ${String(first["schema"])}. This page reads schema ${SCHEMA_VERSION} only.`,
    };
  }
  const tests = first["tests"];
  if (!isObject(tests) || Object.keys(tests).length === 0 || !Object.values(tests).every(testOk)) {
    return { ok: false, message: "This file claims schema 2 but its tests are missing or malformed." };
  }
  return { ok: true, result: first as unknown as ResultDict };
}

export function resultFileName(): string {
  return "fourfold-result.json";
}

export function serialiseResult(result: ResultDict): string {
  return `${JSON.stringify(result, null, 2)}\n`;
}

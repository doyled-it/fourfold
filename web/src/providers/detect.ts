import type { ProviderId } from "./types";

type Rule = { prefixes: string[]; provider: ProviderId; confidence: "high" | "medium" };

// Order matters: sk-ant- and sk-or- also start with sk-, so they come first.
const RULES: Rule[] = [
  { prefixes: ["sk-ant-"], provider: "anthropic", confidence: "high" },
  { prefixes: ["sk-or-"], provider: "openrouter", confidence: "high" },
  { prefixes: ["sk-proj-", "sk-svcacct-", "sk-admin-"], provider: "openai", confidence: "high" },
  { prefixes: ["AIza"], provider: "gemini", confidence: "high" },
  // Legacy OpenAI keys. Other vendors also use sk-, so this is a guess.
  { prefixes: ["sk-"], provider: "openai", confidence: "medium" },
];

function match(key: string): Rule | null {
  const k = key.trim();
  for (const rule of RULES) {
    for (const prefix of rule.prefixes) {
      if (k.startsWith(prefix) && k.length > prefix.length) return rule;
    }
  }
  return null;
}

/** Guess the provider from a key's prefix. Only a suggestion: the user can override it. */
export function detectProvider(key: string): ProviderId | null {
  return match(key)?.provider ?? null;
}

export function detectConfidence(key: string): "high" | "medium" | null {
  return match(key)?.confidence ?? null;
}

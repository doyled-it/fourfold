import type { ProviderId, ProviderInfo } from "./types";

export const PROVIDERS: readonly ProviderInfo[] = [
  {
    id: "anthropic",
    label: "Anthropic",
    defaultModel: "claude-sonnet-5-5",
    suggestedModels: ["claude-haiku-5-5", "claude-opus-5-5"],
    direct: true,
    keyHint: "Starts with sk-ant-",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    defaultModel: "anthropic/claude-sonnet-5-5",
    suggestedModels: ["openai/gpt-4.1-mini", "google/gemini-2.5-flash"],
    direct: true,
    keyHint: "Starts with sk-or-",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    defaultModel: "gemini-2.5-flash",
    suggestedModels: ["gemini-2.5-pro"],
    direct: true,
    keyHint: "Starts with AIza",
  },
  {
    id: "openai",
    label: "OpenAI",
    defaultModel: "gpt-4.1-mini",
    suggestedModels: ["gpt-4.1", "gpt-4o-mini"],
    direct: false,
    keyHint: "Starts with sk-proj- or sk-",
  },
];

export const PROVIDER_IDS: readonly ProviderId[] = PROVIDERS.map((p) => p.id);

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === "string" && (PROVIDER_IDS as readonly string[]).includes(value);
}

export function providerInfo(id: ProviderId): ProviderInfo {
  const info = PROVIDERS.find((p) => p.id === id);
  if (info === undefined) throw new Error(`unknown provider '${id}'`);
  return info;
}

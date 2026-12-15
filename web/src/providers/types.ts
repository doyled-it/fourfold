export type ProviderId = "anthropic" | "openrouter" | "gemini" | "openai";

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  defaultModel: string;
  suggestedModels: string[];
  /** True when the browser can call the provider directly. OpenAI is unproven: the relay is the fallback. */
  direct: boolean;
  /** A short hint about what the key looks like. */
  keyHint: string;
}

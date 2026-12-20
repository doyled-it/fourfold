// OpenRouter chat completions, recorded from the documentation, not from live calls.
// Read on 2026-12-14:
//   https://openrouter.ai/docs/api-reference/errors  (error shape {"error":{"code","message","metadata"}},
//   and failures that arrive with HTTP 200: a top-level "error" field, or "error" on choices[0]
//   with finish_reason "error")
// The success body is the OpenAI chat completion shape that OpenRouter documents as compatible.

export const DOCUMENTED_BODY_KEYS = [
  "model",
  "messages",
  "response_format",
  "max_tokens",
  "max_completion_tokens",
  "temperature",
  "top_p",
  "seed",
  "stop",
  "stream",
  "tools",
  "tool_choice",
  "provider",
  "models",
  "route",
  "transforms",
  "usage",
  "reasoning",
] as const;
export const REQUIRED_BODY_KEYS = ["model", "messages"] as const;
export const DOCUMENTED_HEADERS = ["authorization", "content-type", "http-referer", "x-title"] as const;

export const success = (content: string) => ({
  id: "gen-abc123",
  object: "chat.completion",
  created: 1741569952,
  model: "anthropic/claude-sonnet-5-5",
  provider: "Anthropic",
  choices: [{ index: 0, message: { role: "assistant", content, refusal: null }, finish_reason: "stop" }],
  usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
});

export const errorShape = (code: number, message: string, metadata: Record<string, unknown> = {}) => ({
  error: { code, message, metadata },
});

/** HTTP 200 whose body is an error with no usable choices. */
export const topLevelErrorOn200 = errorShape(502, "Provider disconnected", { error_type: "provider_unavailable" });

/** HTTP 200 where the error sits on the choice, with finish_reason "error". */
export const choiceErrorOn200 = {
  id: "gen-abc123",
  object: "chat.completion",
  model: "openai/gpt-4o",
  choices: [
    {
      index: 0,
      message: { role: "assistant", content: "" },
      finish_reason: "error",
      error: { code: 429, message: "Upstream rate limit", metadata: {} },
    },
  ],
};

export const missingAuth = { error: { message: "Missing Authentication header", code: 401 } };

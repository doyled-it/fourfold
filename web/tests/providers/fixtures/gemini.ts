// Gemini through its OpenAI-compatible endpoint, recorded from the documentation, not from live calls.
// Read on 2026-12-14:
//   https://aistudio.google.com/docs/openai (was ai.google.dev/gemini-api/docs/openai)
//   Base URL https://generativelanguage.googleapis.com/v1beta/openai/, auth is
//   "Authorization: Bearer $GEMINI_API_KEY", chat completions is the OpenAI shape.
// The page documents no error format. The error array form below is what the CORS spike saw in the
// browser (docs/superpowers/reports/2026-12-14-cors-spike.md), so it is observed, not documented.

export const DOCUMENTED_BODY_KEYS = [
  "model",
  "messages",
  "response_format",
  "max_tokens",
  "max_completion_tokens",
  "temperature",
  "top_p",
  "n",
  "stop",
  "stream",
  "tools",
  "tool_choice",
  "reasoning_effort",
] as const;
export const REQUIRED_BODY_KEYS = ["model", "messages"] as const;
export const DOCUMENTED_HEADERS = ["authorization", "content-type"] as const;

export const success = (content: string) => ({
  choices: [{ finish_reason: "stop", index: 0, message: { content, role: "assistant" } }],
  created: 1741569952,
  model: "gemini-2.5-flash",
  object: "chat.completion",
  usage: { completion_tokens: 10, prompt_tokens: 19, total_tokens: 29 },
});

export const errorArray = (code: number, message: string, status: string) => [
  { error: { code, message, status } },
];

export const badKey = errorArray(400, "API key not valid. Please pass a valid API key.", "INVALID_ARGUMENT");
export const quota = errorArray(429, "Resource has been exhausted (e.g. check quota).", "RESOURCE_EXHAUSTED");

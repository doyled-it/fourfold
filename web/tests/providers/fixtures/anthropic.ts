// Anthropic Messages API, recorded from the documentation, not from live calls.
// Read on 2026-12-14:
//   https://platform.claude.com/docs/en/api/messages      (request fields, tool_use block)
//   https://platform.claude.com/docs/en/api/errors        (error envelope and status codes)
//   https://platform.claude.com/docs/en/api/handling-stop-reasons (stop_reason values, mixed content)
// Browser opt-in header: see docs/superpowers/reports/2026-12-14-cors-spike.md.

/** Body fields the docs list for POST /v1/messages (the subset a client of ours could use). */
export const DOCUMENTED_BODY_KEYS = [
  "model",
  "max_tokens",
  "messages",
  "system",
  "tools",
  "tool_choice",
  "temperature",
  "top_p",
  "top_k",
  "thinking",
  "stream",
  "stop_sequences",
  "metadata",
  "output_config",
  "service_tier",
] as const;
export const REQUIRED_BODY_KEYS = ["model", "max_tokens", "messages"] as const;

export const DOCUMENTED_HEADERS = [
  "x-api-key",
  "anthropic-version",
  "anthropic-dangerous-direct-browser-access",
  "content-type",
] as const;

export const DOCUMENTED_TOOL_KEYS = ["name", "description", "input_schema", "cache_control", "type"] as const;
export const DOCUMENTED_TOOL_CHOICE_KEYS = ["type", "name", "disable_parallel_tool_use"] as const;
export const DOCUMENTED_TEXT_BLOCK_KEYS = ["type", "text", "cache_control", "citations"] as const;
export const DOCUMENTED_MESSAGE_KEYS = ["role", "content"] as const;

/** A forced tool call that answers. */
export const toolUseResponse = (input: unknown) => ({
  id: "msg_01234",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-5-5",
  content: [{ type: "tool_use", id: "toolu_01D7FLrfh4GYq7yT1ULFeyMV", name: "answer", input }],
  stop_reason: "tool_use",
  stop_sequence: null,
  usage: { input_tokens: 120, output_tokens: 45 },
});

/** Text block first, then the tool call (documented mixed content shape). */
export const mixedContentResponse = (input: unknown) => ({
  id: "msg_01234",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-5-5",
  content: [
    { type: "text", text: "I'll record the answers now." },
    { type: "tool_use", id: "toolu_01PjgRJLbXrXEMZwDNYLnBqk", name: "answer", input },
  ],
  stop_reason: "tool_use",
  stop_sequence: null,
  usage: { input_tokens: 120, output_tokens: 45 },
});

/** The response hit max_tokens. If the cut lands inside a tool call the input is incomplete. */
export const maxTokensResponse = {
  id: "msg_01234",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-5-5",
  content: [{ type: "tool_use", id: "toolu_01D7FLrfh4GYq7yT1ULFeyMV", name: "answer", input: { answers: [] } }],
  stop_reason: "max_tokens",
  stop_sequence: null,
  usage: { input_tokens: 120, output_tokens: 8192 },
};

/** stop_reason refusal comes back as HTTP 200. */
export const refusalResponse = {
  id: "msg_01234",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-5-5",
  content: [{ type: "text", text: "I can't help with that." }],
  stop_reason: "refusal",
  stop_sequence: null,
  usage: { input_tokens: 120, output_tokens: 8 },
};

export const textOnlyResponse = {
  id: "msg_01234",
  type: "message",
  role: "assistant",
  content: [{ type: "text", text: "Here you go" }],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 },
};

/** Error envelope: top-level type "error", error.type and error.message, and a request_id. */
export const errorEnvelope = (type: string, message: string) => ({
  type: "error",
  error: { type, message },
  request_id: "req_011CSHoEeqs5C35K2UUqR7Fy",
});

/** The documented HTTP codes and their error types. */
export const ERROR_CODES: [number, string][] = [
  [400, "invalid_request_error"],
  [401, "authentication_error"],
  [402, "billing_error"],
  [403, "permission_error"],
  [404, "not_found_error"],
  [413, "request_too_large"],
  [429, "rate_limit_error"],
  [500, "api_error"],
  [504, "timeout_error"],
  [529, "overloaded_error"],
];

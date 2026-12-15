// OpenAI Chat Completions, recorded from the documentation, not from live calls.
// Read on 2026-12-14:
//   https://developers.openai.com/api/reference/resources/chat  (request fields, response_format
//   json_schema, ChatCompletion object, finish_reason values; max_tokens is deprecated for
//   max_completion_tokens)
// The error envelope {"error":{"message","type","param","code"}} matches the recorded cassette
// tests/cassettes/test_auth_error_becomes_backend_error_without_key.yaml in this repository.

export const DOCUMENTED_BODY_KEYS = [
  "model",
  "messages",
  "response_format",
  "max_completion_tokens",
  "max_tokens",
  "temperature",
  "top_p",
  "seed",
  "n",
  "stop",
  "stream",
  "tools",
  "tool_choice",
  "reasoning_effort",
  "store",
  "metadata",
] as const;
export const REQUIRED_BODY_KEYS = ["model", "messages"] as const;
export const DOCUMENTED_MESSAGE_KEYS = ["role", "content", "name"] as const;
export const DOCUMENTED_JSON_SCHEMA_KEYS = ["name", "description", "schema", "strict"] as const;
export const DOCUMENTED_RESPONSE_FORMAT_KEYS = ["type", "json_schema"] as const;
export const DOCUMENTED_HEADERS = ["authorization", "content-type"] as const;

export const chatSuccess = (content: string | null, extra: Record<string, unknown> = {}, finish = "stop") => ({
  id: "chatcmpl-B9MBs8CjcvOU2jLn4n570S5qMJKcT",
  object: "chat.completion",
  created: 1741569952,
  model: "gpt-4.1-mini-2025-04-14",
  choices: [
    {
      index: 0,
      message: { role: "assistant", content, refusal: null, annotations: [], ...extra },
      logprobs: null,
      finish_reason: finish,
    },
  ],
  usage: { prompt_tokens: 19, completion_tokens: 10, total_tokens: 29 },
  service_tier: "default",
});

/** content is null and refusal carries the model's message. */
export const refusal = chatSuccess(null, { refusal: "I'm sorry, I cannot assist with that request." });
export const lengthTruncated = chatSuccess('{"answers":[{"id":1,', {}, "length");
export const contentFilter = chatSuccess(null, {}, "content_filter");
export const emptyChoices = { id: "chatcmpl-1", object: "chat.completion", created: 1, model: "m", choices: [] };

export const errorEnvelope = (message: string, type: string, code: string | null = null) => ({
  error: { message, type, param: null, code },
});

export const invalidKey = errorEnvelope(
  "Incorrect API key provided: sk-proj-********************abcd. You can find your API key at https://platform.openai.com/account/api-keys.",
  "invalid_request_error",
  "invalid_api_key",
);
export const schemaRefused = errorEnvelope(
  "Invalid parameter: 'response_format' of type 'json_schema' is not supported with this model.",
  "invalid_request_error",
);
export const rateLimited = errorEnvelope("Rate limit reached for gpt-4.1-mini", "requests", "rate_limit_exceeded");

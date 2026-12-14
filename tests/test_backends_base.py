from typing import Literal

import pytest
from pydantic import BaseModel

from fourfold.backends.base import BackendBase, BackendError, redact, strict_schema


class Verdict(BaseModel):
    verdict: Literal["agree", "disagree"]


class Scripted(BackendBase):
    """A backend that returns canned raw replies and records its prompts."""

    name = "scripted"

    def __init__(self, replies: list[str]):
        self.replies = list(replies)
        self.prompts: list[str] = []

    def _raw_json(self, prompt: str, response_model: type[BaseModel]) -> str:
        self.prompts.append(prompt)
        return self.replies.pop(0)

    def _secrets(self) -> list[str]:
        return ["sk-super-secret-value"]


def test_redact_replaces_every_secret():
    out = redact("bad key sk-abc123 and tok-999 here", ["sk-abc123", "tok-999"])
    assert "sk-abc123" not in out and "tok-999" not in out
    assert out.count("[REDACTED]") == 2


def test_redact_ignores_empty_secrets_and_none():
    assert redact("hello", ["", None]) == "hello"


def test_redact_masks_key_shaped_tokens_even_when_unknown():
    assert "sk-ant-api03-abcdefghijklmnop" not in redact(
        "header sk-ant-api03-abcdefghijklmnop", []
    )


def test_ask_returns_validated_model():
    backend = Scripted(['{"verdict": "agree"}'])
    assert backend.ask("q", Verdict) == Verdict(verdict="agree")
    assert len(backend.prompts) == 1


def test_ask_retries_once_after_invalid_json_then_succeeds():
    backend = Scripted(["not json at all", '{"verdict": "disagree"}'])
    assert backend.ask("q", Verdict).verdict == "disagree"
    assert len(backend.prompts) == 2
    assert "q" in backend.prompts[1]
    assert "valid JSON" in backend.prompts[1]


def test_retry_prompt_states_validation_error_and_no_secret():
    backend = Scripted(['{"verdict": "maybe"}', '{"verdict": "agree"}'])
    backend.ask("q", Verdict)
    retry = backend.prompts[1]
    assert "verdict" in retry
    assert "sk-super-secret-value" not in retry


def test_ask_raises_backend_error_after_second_failure():
    backend = Scripted(["nope", '{"verdict": "maybe"}'])
    with pytest.raises(BackendError) as info:
        backend.ask("q", Verdict)
    assert len(backend.prompts) == 2
    assert "sk-super-secret-value" not in str(info.value)


def test_ask_accepts_json_wrapped_in_a_code_fence():
    backend = Scripted(['```json\n{"verdict": "agree"}\n```'])
    assert backend.ask("q", Verdict).verdict == "agree"


def test_complete_text_uses_one_field_model():
    backend = Scripted(['{"text": "a summary"}'])
    assert backend.complete_text("summarize") == "a summary"


def test_backend_error_is_an_exception():
    assert issubclass(BackendError, Exception)


def test_strict_schema_keeps_mapping_value_schema():
    class WithMap(BaseModel):
        counts: dict[str, int]

    schema = strict_schema(WithMap)
    assert schema["properties"]["counts"]["additionalProperties"] == {"type": "integer"}
    assert schema["additionalProperties"] is False
    assert schema["required"] == ["counts"]

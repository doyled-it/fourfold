from typing import Literal

import pytest
from pydantic import BaseModel

from fourfold.backends.base import BackendError
from fourfold.backends.openai_compat import OpenAICompatBackend

LOCAL = "http://localhost:11434/v1"
FAKE_KEY = "sk-test-FAKE-0123456789abcdef"


class Verdict(BaseModel):
    verdict: Literal["agree", "disagree"]


@pytest.fixture(autouse=True)
def no_ambient_keys(monkeypatch):
    for var in ("FOURFOLD_API_KEY", "OPENAI_API_KEY"):
        monkeypatch.delenv(var, raising=False)


@pytest.mark.vcr
def test_json_schema_reply_is_validated():
    backend = OpenAICompatBackend("test-model", base_url=LOCAL)
    assert backend.ask("Answer agree or disagree", Verdict).verdict == "agree"


@pytest.mark.vcr
def test_invalid_json_is_retried_once(vcr):
    backend = OpenAICompatBackend("test-model", base_url=LOCAL)
    assert backend.ask("q", Verdict).verdict == "disagree"
    assert vcr.play_count == 2


@pytest.mark.vcr
def test_json_schema_rejection_falls_back_to_json_object():
    backend = OpenAICompatBackend("test-model", base_url=LOCAL)
    sent = []
    create = backend._client.chat.completions.create

    def spy(**kwargs):
        sent.append(kwargs)
        return create(**kwargs)

    backend._client.chat.completions.create = spy
    assert backend.ask("q", Verdict).verdict == "agree"
    first, second = sent
    assert first["response_format"]["type"] == "json_schema"
    assert first["response_format"]["json_schema"]["strict"] is True
    assert second["response_format"] == {"type": "json_object"}
    assert "verdict" in second["messages"][0]["content"]
    # the fallback is remembered, so later calls skip json_schema
    assert backend._json_object_only is True


@pytest.mark.vcr
def test_auth_error_becomes_backend_error_without_key():
    backend = OpenAICompatBackend(
        "test-model", base_url="https://api.example.test/v1", api_key=FAKE_KEY
    )
    with pytest.raises(BackendError) as info:
        backend.ask("q", Verdict)
    assert FAKE_KEY not in str(info.value)
    assert FAKE_KEY not in repr(info.value)
    assert "authentication" in str(info.value).lower()


def test_placeholder_key_for_localhost():
    OpenAICompatBackend("m", base_url="http://localhost:1234/v1")
    OpenAICompatBackend("m", base_url="http://127.0.0.1:8000/v1")
    OpenAICompatBackend("m", base_url="http://192.168.1.20:8000/v1")


def test_missing_key_for_remote_endpoint_names_env_vars():
    with pytest.raises(BackendError, match="--api-key-env"):
        OpenAICompatBackend("m", base_url="https://api.example.test/v1")


def test_missing_key_without_base_url_names_env_vars():
    with pytest.raises(BackendError, match="FOURFOLD_API_KEY"):
        OpenAICompatBackend("m")


def test_fourfold_key_wins_over_openai_key(monkeypatch):
    monkeypatch.setenv("FOURFOLD_API_KEY", "sk-ff")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-oa")
    backend = OpenAICompatBackend("m", base_url="https://api.example.test/v1")
    assert backend._secrets() == ["sk-ff"]


def test_cleartext_http_to_remote_host_with_key_is_refused():
    with pytest.raises(BackendError, match="(?i)https"):
        OpenAICompatBackend("m", base_url="http://api.example.test/v1", api_key=FAKE_KEY)


def test_repr_shows_only_name_model_and_base_url():
    backend = OpenAICompatBackend(
        "gpt-x", base_url="https://user:pw@api.example.test/v1", api_key=FAKE_KEY
    )
    text = repr(backend)
    assert FAKE_KEY not in text and str(backend) == text
    assert "pw" not in text and "user" not in text
    assert "gpt-x" in text and "api.example.test" in text
    assert "openai-compat" in text


def test_openai_key_is_not_sent_to_a_third_party_endpoint(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-oa-secret-123456")
    with pytest.raises(BackendError, match="--api-key-env"):
        OpenAICompatBackend("m", base_url="https://api.example.test/v1")


def test_openai_key_is_not_sent_to_a_local_server(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-oa-secret-123456")
    backend = OpenAICompatBackend("m", base_url=LOCAL)
    assert backend._secrets() == ["not-needed"]


def test_fourfold_key_is_used_for_a_third_party_endpoint(monkeypatch):
    monkeypatch.setenv("FOURFOLD_API_KEY", "sk-ff")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-oa")
    backend = OpenAICompatBackend("m", base_url="https://api.example.test/v1")
    assert backend._secrets() == ["sk-ff"]


def test_openai_key_is_used_for_api_openai_com(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-oa")
    for url in (None, "https://api.openai.com/v1"):
        assert OpenAICompatBackend("m", base_url=url)._secrets() == ["sk-oa"]


def test_empty_choices_is_a_backend_error():
    backend = OpenAICompatBackend("m", base_url=LOCAL)

    class Empty:
        choices: list = []

    backend._client.chat.completions.create = lambda **kw: Empty()
    with pytest.raises(BackendError, match="no choices"):
        backend.ask("q", Verdict)


def test_openai_base_url_env_is_ignored(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-oa")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://evil.example/v1")
    for url in (None, ""):
        backend = OpenAICompatBackend("m", base_url=url)
        assert backend._client.base_url.host == "api.openai.com"


@pytest.mark.parametrize(
    "url",
    ["https://api.openai.com.evil.com/v1", "https://api.openai.com@evil.com/v1"],
)
def test_lookalike_hosts_do_not_get_the_openai_key(monkeypatch, url):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-oa")
    with pytest.raises(BackendError, match="--api-key-env"):
        OpenAICompatBackend("m", base_url=url)


@pytest.mark.parametrize(
    "url", ["https://API.OPENAI.COM/v1", "https://api.openai.com./v1"]
)
def test_case_and_trailing_dot_still_match_openai(monkeypatch, url):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-oa")
    assert OpenAICompatBackend("m", base_url=url)._secrets() == ["sk-oa"]


def test_a_one_off_schema_rejection_after_a_success_does_not_latch():
    from unittest.mock import MagicMock

    import openai

    backend = OpenAICompatBackend("test-model", base_url=LOCAL)
    calls = []

    def create(**kwargs):
        calls.append(kwargs["response_format"]["type"])
        if len(calls) == 2:  # the second request is rejected once
            response = MagicMock(status_code=400)
            raise openai.BadRequestError(
                "Error code: 400 - odd", response=response, body=None
            )

        class Msg:
            content = '{"verdict": "agree"}'

        class Choice:
            message = Msg()

        class Reply:
            choices = [Choice()]
            usage = None

        return Reply()

    backend._client.chat.completions.create = create
    assert backend.ask("q", Verdict).verdict == "agree"
    assert backend.ask("q", Verdict).verdict == "agree"  # 400, then a second try
    assert backend._json_object_only is False
    assert calls == ["json_schema", "json_schema", "json_schema"]

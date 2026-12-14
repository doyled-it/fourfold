import pytest

from fourfold.backends.base import BackendError
from fourfold.backends.factory import make_backend
from fourfold.backends.harness import HarnessBackend
from fourfold.backends.openai_compat import OpenAICompatBackend


def test_harness_and_endpoint_conflict():
    with pytest.raises(BackendError, match="(?i)harness.*endpoint"):
        make_backend("http://localhost:11434/v1", "m", "claude")


def test_nothing_given_is_an_error():
    with pytest.raises(BackendError, match="(?i)--harness|--endpoint|--model"):
        make_backend(None, None, None)


def test_endpoint_requires_model():
    with pytest.raises(BackendError, match="(?i)model"):
        make_backend("http://localhost:11434/v1", None, None)


def test_unknown_harness_is_rejected():
    with pytest.raises(BackendError, match="(?i)claude.*codex"):
        make_backend(None, None, "gemini")


def test_harness_with_api_key_env_is_rejected():
    with pytest.raises(BackendError, match="(?i)api.key"):
        make_backend(None, None, "claude", api_key_env="MY_KEY")


def test_harness_backend_is_built():
    backend = make_backend(None, "sonnet", "claude")
    assert isinstance(backend, HarnessBackend)
    assert backend.name == "claude"


def test_endpoint_backend_is_built_for_local_server(monkeypatch):
    for var in ("FOURFOLD_API_KEY", "OPENAI_API_KEY"):
        monkeypatch.delenv(var, raising=False)
    backend = make_backend("http://localhost:11434/v1", "llama3", None)
    assert isinstance(backend, OpenAICompatBackend)


def test_api_key_env_is_read_by_name(monkeypatch):
    monkeypatch.setenv("MY_PROVIDER_KEY", "sk-from-custom-var")
    backend = make_backend("https://api.example.test/v1", "m", None, "MY_PROVIDER_KEY")
    assert "sk-from-custom-var" not in repr(backend)


def test_missing_api_key_env_names_the_variable(monkeypatch):
    monkeypatch.delenv("MY_PROVIDER_KEY", raising=False)
    with pytest.raises(BackendError, match="MY_PROVIDER_KEY"):
        make_backend("https://api.example.test/v1", "m", None, "MY_PROVIDER_KEY")

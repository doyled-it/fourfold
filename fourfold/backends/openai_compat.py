"""OpenAI-compatible chat completions (OpenAI, Ollama, vLLM, LM Studio, ...)."""

from __future__ import annotations

import ipaddress
import json
import os
from urllib.parse import urlsplit

import openai
from pydantic import BaseModel

from fourfold.backends.base import (
    BackendBase,
    BackendError,
    redact,
    strict_schema,
    truncate,
)

KEY_ENV_VARS = ("FOURFOLD_API_KEY", "OPENAI_API_KEY")
PLACEHOLDER_KEY = "not-needed"
OPENAI_BASE_URL = "https://api.openai.com/v1"


def _host(base_url: str) -> str:
    return (urlsplit(base_url).hostname or "").lower().removesuffix(".")


def is_local_host(host: str) -> bool:
    """True for localhost and loopback, private or link-local addresses."""
    if host == "localhost" or host.endswith(".localhost"):
        return True
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    return ip.is_loopback or ip.is_private or ip.is_link_local


def safe_url(base_url: str | None) -> str | None:
    """The URL without credentials, query or fragment, for display."""
    if not base_url:
        return None
    parts = urlsplit(base_url)
    host = parts.hostname or ""
    if parts.port:
        host = f"{host}:{parts.port}"
    return f"{parts.scheme}://{host}{parts.path}"


class OpenAICompatBackend(BackendBase):
    name = "openai-compat"

    def __init__(
        self,
        model: str,
        base_url: str | None = None,
        api_key: str | None = None,
        timeout: float = 120.0,
    ):
        self.model = model
        self.base_url = base_url
        self._json_object_only = False
        # True once a json_schema request has worked: a later 400 is then a
        # one-off, not a sign that the endpoint lacks json_schema support.
        self._schema_worked = False
        # Running totals for cost accounting (calibration reads them).
        self.usage = {"calls": 0, "prompt_tokens": 0, "completion_tokens": 0}
        self._api_key = self._resolve_key(api_key, base_url)
        self._client = openai.OpenAI(
            api_key=self._api_key,
            # Always explicit: the SDK would otherwise read OPENAI_BASE_URL and
            # could send the key to a host the user never chose here.
            base_url=base_url or OPENAI_BASE_URL,
            timeout=timeout,
        )

    @staticmethod
    def _resolve_key(api_key: str | None, base_url: str | None) -> str:
        host = _host(base_url) if base_url else ""
        local = bool(base_url) and is_local_host(host)
        # OPENAI_API_KEY is only read for OpenAI itself, so it never goes to
        # a third-party or local server by accident.
        openai_host = not base_url or host == "api.openai.com"
        env_vars = KEY_ENV_VARS if openai_host else KEY_ENV_VARS[:1]
        key = api_key or next(
            (os.environ[v] for v in env_vars if os.environ.get(v)), None
        )
        if key is None:
            if local:
                return PLACEHOLDER_KEY
            hint = (
                "Set FOURFOLD_API_KEY or OPENAI_API_KEY."
                if openai_host
                else "Set FOURFOLD_API_KEY, or pass --api-key-env NAME to read "
                "the key from another variable. OPENAI_API_KEY is not sent to "
                "other endpoints."
            )
            raise BackendError(f"No API key found. {hint}")
        if base_url and urlsplit(base_url).scheme != "https" and not local:
            raise BackendError(
                "Refusing to send an API key over cleartext http to a remote "
                "host. Use an https endpoint."
            )
        return key

    def __repr__(self) -> str:
        return (
            f"OpenAICompatBackend(name={self.name!r}, model={self.model!r}, "
            f"base_url={safe_url(self.base_url)!r})"
        )

    def _secrets(self) -> list[str]:
        return [self._api_key]

    def _call(self, content: str, response_format: dict) -> str:
        response = self._client.chat.completions.create(
            model=self.model,
            messages=[{"role": "user", "content": content}],
            response_format=response_format,  # type: ignore[arg-type]
        )
        self.usage["calls"] += 1
        used = getattr(response, "usage", None)
        if used is not None:
            self.usage["prompt_tokens"] += getattr(used, "prompt_tokens", 0) or 0
            self.usage["completion_tokens"] += getattr(used, "completion_tokens", 0) or 0
        if not response.choices:
            raise BackendError("the API returned no choices.")
        return response.choices[0].message.content or ""

    def _raw_json(self, prompt: str, response_model: type[BaseModel]) -> str:
        schema = strict_schema(response_model)
        schema_error: Exception | None = None
        try:
            if not self._json_object_only:
                schema_format = {
                    "type": "json_schema",
                    "json_schema": {
                        "name": response_model.__name__,
                        "schema": schema,
                        "strict": True,
                    },
                }
                # After a success, one more try before treating a 400 as real.
                for attempt in range(2 if self._schema_worked else 1):
                    try:
                        reply = self._call(prompt, schema_format)
                        self._schema_worked = True
                        return reply
                    except (
                        openai.BadRequestError,
                        openai.UnprocessableEntityError,
                    ) as error:
                        schema_error = error
                if not self._schema_worked:
                    self._json_object_only = True
            return self._call(
                f"{prompt}\n\nReply with only a JSON object matching this JSON "
                f"schema:\n{json.dumps(schema)}",
                {"type": "json_object"},
            )
        except openai.AuthenticationError:
            raise BackendError(
                f"{self.name}: authentication failed (HTTP 401). Check the API key."
            ) from None
        except openai.PermissionDeniedError:
            raise BackendError(
                f"{self.name}: the API key was refused (HTTP 403)."
            ) from None
        except openai.APITimeoutError:
            raise BackendError(f"{self.name}: request timed out.") from None
        except openai.APIConnectionError:
            raise BackendError(
                f"{self.name}: could not connect to {safe_url(self.base_url) or 'the API'}."
            ) from None
        except openai.APIStatusError as error:
            detail = truncate(redact(str(error), self._secrets()))
            if schema_error is not None:
                first = truncate(redact(str(schema_error), self._secrets()))
                detail = f"{detail} (the json_schema request failed first: {first})"
            raise BackendError(f"{self.name}: request failed: {detail}") from None

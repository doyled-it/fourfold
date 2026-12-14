"""Shared backend contract: parse, validate, retry once, never leak a secret."""

from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Protocol

from pydantic import BaseModel, ValidationError


class BackendError(Exception):
    """A backend failed. The message never contains a key."""


# Key-shaped tokens are masked even when we do not know the exact secret.
_KEY_SHAPE = re.compile(r"\b(?:sk|pk|rk)-[A-Za-z0-9_\-]{8,}")
_MAX_DETAIL = 500


def redact(text: str, secrets: Iterable[str | None] = ()) -> str:
    """Replace every known secret, and anything shaped like an API key."""
    for secret in sorted((s for s in secrets if s), key=len, reverse=True):
        text = text.replace(secret, "[REDACTED]")
    return _KEY_SHAPE.sub("[REDACTED]", text)


def truncate(text: str, limit: int = _MAX_DETAIL) -> str:
    text = text.strip()
    return text if len(text) <= limit else text[:limit] + "...[truncated]"


class Backend(Protocol):
    name: str

    def ask(self, prompt: str, response_model: type[BaseModel]) -> BaseModel: ...

    def complete_text(self, prompt: str) -> str: ...


class _Text(BaseModel):
    text: str


_FENCE = re.compile(r"^```[a-zA-Z]*\s*\n(.*?)\n?```\s*$", re.DOTALL)


def _strip_fence(raw: str) -> str:
    raw = raw.strip()
    match = _FENCE.match(raw)
    return match.group(1).strip() if match else raw


def _describe(error: Exception) -> str:
    """A short description of a parse failure. Never echoes the model's input."""
    if isinstance(error, ValidationError):
        parts = [
            f"{'.'.join(str(p) for p in e['loc']) or '(root)'}: {e['msg']}"
            for e in error.errors(include_input=False, include_url=False)
        ]
        return "; ".join(parts)
    return str(error)


def strict_schema(model: type[BaseModel]) -> dict:
    """JSON schema in the shape strict structured-output modes require.

    Every object closes with additionalProperties false and lists all of its
    properties as required.
    """
    schema = model.model_json_schema()

    def walk(node: object) -> None:
        if isinstance(node, dict):
            if node.get("type") == "object" or "properties" in node:
                if not isinstance(node.get("additionalProperties"), dict):
                    node["additionalProperties"] = False
                node["required"] = list(node.get("properties", {}))
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(schema)
    return schema


class BackendBase:
    """Implements ask() and complete_text() on top of one raw JSON call."""

    name: str = "backend"

    def _raw_json(self, prompt: str, response_model: type[BaseModel]) -> str:
        raise NotImplementedError

    def _secrets(self) -> list[str]:
        return []

    def ask(self, prompt: str, response_model: type[BaseModel]) -> BaseModel:
        current = prompt
        last = ""
        for attempt in range(2):
            raw = self._raw_json(current, response_model)
            try:
                return response_model.model_validate_json(_strip_fence(raw))
            except (ValidationError, ValueError) as error:
                last = truncate(redact(_describe(error), self._secrets()))
                current = (
                    f"{prompt}\n\nYour previous reply was rejected: {last}\n"
                    "Reply again with only valid JSON that matches the schema."
                )
        raise BackendError(f"{self.name}: reply failed validation twice ({last})")

    def complete_text(self, prompt: str) -> str:
        return self.ask(prompt, _Text).text  # type: ignore[attr-defined]

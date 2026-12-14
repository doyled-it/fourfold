"""Build a backend from the options a user gives."""

from __future__ import annotations

import os

from fourfold.backends.base import Backend, BackendError
from fourfold.backends.harness import HarnessBackend
from fourfold.backends.openai_compat import OpenAICompatBackend

HARNESSES = ("claude", "codex")


def make_backend(
    endpoint: str | None,
    model: str | None,
    harness: str | None,
    api_key_env: str | None = None,
) -> Backend:
    if harness and endpoint:
        raise BackendError("--harness cannot be combined with --endpoint. Pick one.")
    if harness:
        if harness not in HARNESSES:
            raise BackendError(
                f"--harness must be one of: claude, codex (got {harness!r})."
            )
        if api_key_env:
            raise BackendError(
                "An API key variable applies to --endpoint only. A harness uses its "
                "own login."
            )
        return HarnessBackend(harness, model=model)  # type: ignore[arg-type]
    if not endpoint and not model:
        raise BackendError(
            "Choose a backend: --harness claude|codex, or --endpoint and --model."
        )
    if not model:
        raise BackendError("--model is required with --endpoint.")
    api_key = None
    if api_key_env:
        api_key = os.environ.get(api_key_env)
        if not api_key:
            raise BackendError(f"The environment variable {api_key_env} is not set.")
    return OpenAICompatBackend(model, base_url=endpoint, api_key=api_key)

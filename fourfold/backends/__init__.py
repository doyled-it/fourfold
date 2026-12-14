"""Model backends: an OpenAI-compatible endpoint or a local coding harness."""

from fourfold.backends.base import Backend, BackendError, redact
from fourfold.backends.factory import make_backend

__all__ = ["Backend", "BackendError", "make_backend", "redact"]

"""Subprocess adapters for coding harnesses (`claude -p`, `codex exec`).

The prompt carries the document, so it goes to the child on stdin and never
in argv. The child runs in a fresh empty directory with a minimal
environment, so it sees neither the caller's files nor unrelated secrets.
"""

from __future__ import annotations

import json
import os
import shutil
import signal
import subprocess
import tempfile
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from fourfold.backends.base import (
    BackendBase,
    BackendError,
    redact,
    strict_schema,
    truncate,
)

Kind = Literal["claude", "codex"]

INSTALL_HINTS = {
    "claude": "Install Claude Code (npm install -g @anthropic-ai/claude-code) and log in.",
    "codex": "Install the Codex CLI (npm install -g @openai/codex) and log in.",
}

# Proxy and CA settings are not secrets and a harness behind a proxy needs them.
_NETWORK_ENV = (
    "HTTPS_PROXY",
    "HTTP_PROXY",
    "NO_PROXY",
    "ALL_PROXY",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
    "REQUESTS_CA_BUNDLE",
    "NODE_EXTRA_CA_CERTS",
)
BASE_ENV = (
    "PATH",
    "HOME",
    "TERM",
    "LANG",
    "LC_ALL",
    "TMPDIR",
    *_NETWORK_ENV,
    *(n.lower() for n in _NETWORK_ENV if n.endswith("PROXY")),
)
AUTH_ENV = {
    "claude": (
        "ANTHROPIC_API_KEY",
        "ANTHROPIC_AUTH_TOKEN",
        "CLAUDE_CODE_OAUTH_TOKEN",
        "ANTHROPIC_BASE_URL",
    ),
    "codex": ("CODEX_API_KEY", "OPENAI_API_KEY", "CODEX_HOME"),
}
# Variables above that hold a credential and must be redacted from errors.
SECRET_ENV = (
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "CODEX_API_KEY",
    "OPENAI_API_KEY",
)


def build_env(kind: Kind) -> dict[str, str]:
    names = BASE_ENV + AUTH_ENV[kind]
    return {n: os.environ[n] for n in names if os.environ.get(n)}


def _kill_group(proc: subprocess.Popen) -> None:
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        proc.kill()


class HarnessBackend(BackendBase):
    def __init__(self, kind: Kind, model: str | None = None, timeout: float = 600.0):
        if kind not in ("claude", "codex"):
            raise BackendError(f"Unknown harness {kind!r}. Use claude or codex.")
        self.kind: Kind = kind
        self.name = kind
        self.model = model
        self.timeout = timeout

    def __repr__(self) -> str:
        return f"HarnessBackend(name={self.name!r}, model={self.model!r})"

    def _secrets(self) -> list[str]:
        return [os.environ[n] for n in SECRET_ENV if os.environ.get(n)]

    # -- subprocess plumbing -------------------------------------------------

    def _run(self, argv: list[str], prompt: str, cwd: Path) -> str:
        exe = shutil.which(argv[0])
        if exe is None:
            raise BackendError(
                f"{argv[0]} was not found on PATH. {INSTALL_HINTS[self.kind]}"
            )
        secrets = self._secrets()
        try:
            proc = subprocess.Popen(
                [exe, *argv[1:]],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                cwd=cwd,
                env=build_env(self.kind),
                shell=False,
                text=True,
                start_new_session=True,
            )
        except OSError as error:
            raise BackendError(
                f"could not start {argv[0]}: {redact(error.strerror or '', secrets)}"
            ) from None
        try:
            stdout, stderr = proc.communicate(prompt, timeout=self.timeout)
        except subprocess.TimeoutExpired:
            _kill_group(proc)
            proc.communicate()
            raise BackendError(
                f"{self.name} timed out after {self.timeout:g} seconds."
            ) from None
        except BaseException:
            _kill_group(proc)
            raise
        if proc.returncode != 0:
            detail = truncate(redact(stderr or stdout, secrets))
            raise BackendError(
                f"{self.name} exited with status {proc.returncode}: {detail}"
            )
        return stdout

    # -- adapters ------------------------------------------------------------

    def _raw_json(self, prompt: str, response_model: type[BaseModel]) -> str:
        with tempfile.TemporaryDirectory(prefix="fourfold-") as root:
            work = Path(root) / "work"  # the child's cwd, always empty
            io = Path(root) / "io"  # schema and output files, outside cwd
            work.mkdir()
            io.mkdir()
            if self.kind == "claude":
                return self._claude(prompt, response_model, work)
            return self._codex(prompt, response_model, work, io)

    def _claude(self, prompt: str, model_cls: type[BaseModel], work: Path) -> str:
        argv = [
            "claude",
            "-p",
            "--output-format",
            "json",
            "--json-schema",
            json.dumps(model_cls.model_json_schema()),
            "--tools",
            "",
            "--no-session-persistence",
            "--strict-mcp-config",
            "--disable-slash-commands",
        ]
        if self.model:
            argv += ["--model", self.model]
        out = self._run(argv, prompt, work)
        try:
            envelope = json.loads(out)
        except ValueError:
            raise BackendError("claude returned output that is not JSON.") from None
        if not isinstance(envelope, dict):
            raise BackendError("claude returned an unexpected JSON shape.")
        if envelope.get("is_error"):
            detail = truncate(redact(str(envelope.get("result", "")), self._secrets()))
            raise BackendError(f"claude reported an error: {detail}")
        structured = envelope.get("structured_output")
        if structured is not None:
            return json.dumps(structured)
        return str(envelope.get("result", ""))

    def _codex(
        self, prompt: str, model_cls: type[BaseModel], work: Path, io: Path
    ) -> str:
        schema_file = io / "schema.json"
        out_file = io / "last-message.txt"
        schema_file.write_text(json.dumps(strict_schema(model_cls)))
        argv = [
            "codex",
            "exec",
            "--output-schema",
            str(schema_file),
            "-o",
            str(out_file),
            "--sandbox",
            "read-only",
            "--skip-git-repo-check",
            "--ephemeral",
        ]
        if self.model:
            argv += ["-m", self.model]
        argv.append("-")  # read the prompt from stdin
        self._run(argv, prompt, work)
        if not out_file.exists() or not out_file.read_text().strip():
            raise BackendError("codex produced no output message.")
        return out_file.read_text()

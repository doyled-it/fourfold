import os
import stat
import time
from pathlib import Path
from typing import Literal

import pytest
from pydantic import BaseModel

from fourfold.backends.base import BackendError
from fourfold.backends.harness import HarnessBackend

FAKE_KEY = "sk-ant-FAKEKEY-0123456789"
OTHER_SECRET = "aws-unrelated-secret-value"


class Verdict(BaseModel):
    verdict: Literal["agree", "disagree"]


@pytest.fixture
def bin_dir(tmp_path, monkeypatch) -> Path:
    path = tmp_path / "bin"
    path.mkdir()
    monkeypatch.setenv("PATH", f"{path}:{os.environ['PATH']}")
    monkeypatch.setenv("ANTHROPIC_API_KEY", FAKE_KEY)
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", OTHER_SECRET)
    monkeypatch.setenv("GITHUB_TOKEN", OTHER_SECRET)
    return path


def fake(bin_dir: Path, name: str, body: str) -> None:
    exe = bin_dir / name
    exe.write_text("#!/bin/sh\n" + body)
    exe.chmod(exe.stat().st_mode | stat.S_IEXEC)


RECORD = """
REC="{rec}"
{{ echo "cwd=$(pwd -P)"; echo "ls=$(ls -A | tr '\\n' ' ')"; for a in "$@"; do echo "arg=$a"; done; }} > "$REC.meta"
env > "$REC.env"
cat > "$REC.stdin"
"""

CLAUDE_OK = RECORD + (
    """echo '{{"type":"result","is_error":false,"structured_output":{{"verdict":"agree"}}}}'\n"""
)

CODEX_OK = (
    RECORD
    + """
OUT=""
SCHEMA=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) OUT="$2"; shift ;;
    --output-schema) SCHEMA="$2"; shift ;;
  esac
  shift
done
echo "$SCHEMA" > "$REC.schemapath"
cp "$SCHEMA" "$REC.schema"
echo '{{"verdict": "disagree"}}' > "$OUT"
echo "progress noise"
"""
)


def args_of(rec: Path) -> list[str]:
    lines = Path(f"{rec}.meta").read_text().splitlines()
    return [x[4:] for x in lines if x.startswith("arg=")]


def meta(rec: Path, key: str) -> str:
    for line in Path(f"{rec}.meta").read_text().splitlines():
        if line.startswith(key + "="):
            return line[len(key) + 1 :]
    raise KeyError(key)


PROMPT = "DOCUMENT-TEXT-MARKER: please say agree or disagree"


def test_claude_success_and_isolation(bin_dir, tmp_path):
    rec = tmp_path / "rec"
    fake(bin_dir, "claude", CLAUDE_OK.format(rec=rec))
    backend = HarnessBackend("claude", model="haiku")
    assert backend.ask(PROMPT, Verdict).verdict == "agree"

    argv = args_of(rec)
    assert argv[0] == "-p"
    assert ["--output-format", "json"] == argv[argv.index("--output-format") :][:2]
    assert "--json-schema" in argv and "--no-session-persistence" in argv
    assert argv[argv.index("--tools") + 1] == ""
    assert argv[argv.index("--model") + 1] == "haiku"
    # prompt on stdin, never in argv; no key in argv
    assert Path(f"{rec}.stdin").read_text() == PROMPT
    assert not any("DOCUMENT-TEXT-MARKER" in a for a in argv)
    assert not any(FAKE_KEY in a for a in argv)
    # fresh empty working directory that is gone afterwards
    cwd = Path(meta(rec, "cwd"))
    assert meta(rec, "ls") == ""
    assert cwd != Path.cwd().resolve() and not cwd.exists()
    # minimal environment
    env = Path(f"{rec}.env").read_text()
    assert os.environ["AWS_SECRET_ACCESS_KEY"] == OTHER_SECRET  # the test set it
    assert "AWS_SECRET_ACCESS_KEY" not in env and OTHER_SECRET not in env
    assert f"ANTHROPIC_API_KEY={FAKE_KEY}" in env


def test_claude_omits_model_flag_when_unset(bin_dir, tmp_path):
    rec = tmp_path / "rec"
    fake(bin_dir, "claude", CLAUDE_OK.format(rec=rec))
    HarnessBackend("claude").ask(PROMPT, Verdict)
    assert "--model" not in args_of(rec)


def test_claude_error_flag_is_a_backend_error(bin_dir):
    fake(
        bin_dir,
        "claude",
        """cat >/dev/null\necho '{"is_error": true, "result": "Not logged in"}'\n""",
    )
    with pytest.raises(BackendError, match="Not logged in"):
        HarnessBackend("claude").ask(PROMPT, Verdict)


def test_claude_falls_back_to_result_text(bin_dir):
    fake(
        bin_dir,
        "claude",
        """cat >/dev/null\necho '{"is_error": false, "result": "{\\"verdict\\": \\"agree\\"}"}'\n""",
    )
    assert HarnessBackend("claude").ask(PROMPT, Verdict).verdict == "agree"


def test_nonzero_exit_redacts_key_and_truncates(bin_dir):
    fake(
        bin_dir,
        "claude",
        f'cat >/dev/null\necho "bad credentials {FAKE_KEY} " >&2\n'
        "i=0; while [ $i -lt 300 ]; do printf 'xxxxxxxxxx' >&2; i=$((i+1)); done\nexit 1\n",
    )
    with pytest.raises(BackendError) as info:
        HarnessBackend("claude").ask(PROMPT, Verdict)
    message = str(info.value)
    assert FAKE_KEY not in message and FAKE_KEY not in repr(info.value)
    assert "[REDACTED]" in message
    assert len(message) < 1000
    assert "exit" in message.lower()


def test_timeout_is_a_backend_error(bin_dir):
    fake(bin_dir, "claude", "cat >/dev/null\nsleep 30\n")
    backend = HarnessBackend("claude", timeout=0.5)
    start = time.monotonic()
    with pytest.raises(BackendError, match="(?i)timed out"):
        backend.ask(PROMPT, Verdict)
    assert time.monotonic() - start < 10


def test_missing_executable_names_install_step(tmp_path, monkeypatch):
    empty = tmp_path / "empty"
    empty.mkdir()
    monkeypatch.setenv("PATH", str(empty))
    with pytest.raises(BackendError, match="(?i)install.*claude|claude.*install"):
        HarnessBackend("claude").ask(PROMPT, Verdict)
    with pytest.raises(BackendError, match="(?i)codex"):
        HarnessBackend("codex").ask(PROMPT, Verdict)


def test_invalid_json_from_harness_retries_once(bin_dir, tmp_path):
    counter = tmp_path / "count"
    fake(
        bin_dir,
        "claude",
        f"""cat >/dev/null
n=$(cat "{counter}" 2>/dev/null || echo 0); echo $((n+1)) > "{counter}"
if [ "$n" = "0" ]; then echo '{{"is_error": false, "structured_output": {{"verdict": "meh"}}}}';
else echo '{{"is_error": false, "structured_output": {{"verdict": "agree"}}}}'; fi
""",
    )
    assert HarnessBackend("claude").ask(PROMPT, Verdict).verdict == "agree"
    assert counter.read_text().strip() == "2"


def test_codex_success_and_isolation(bin_dir, tmp_path):
    rec = tmp_path / "rec"
    fake(bin_dir, "codex", CODEX_OK.format(rec=rec))
    backend = HarnessBackend("codex", model="gpt-x")
    assert backend.ask(PROMPT, Verdict).verdict == "disagree"

    argv = args_of(rec)
    assert argv[0] == "exec"
    assert argv[argv.index("--sandbox") + 1] == "read-only"
    for flag in ("--skip-git-repo-check", "--ephemeral", "--output-schema", "-o"):
        assert flag in argv
    assert argv[argv.index("-m") + 1] == "gpt-x"
    assert argv[-1] == "-"  # read the prompt from stdin
    assert Path(f"{rec}.stdin").read_text() == PROMPT
    assert not any("DOCUMENT-TEXT-MARKER" in a for a in argv)
    # cwd is empty; the schema file lived elsewhere in the temp tree, now deleted
    assert meta(rec, "ls") == ""
    schema_path = Path(Path(f"{rec}.schemapath").read_text().strip())
    assert not schema_path.exists() and not Path(meta(rec, "cwd")).exists()
    assert '"verdict"' in Path(f"{rec}.schema").read_text()
    env = Path(f"{rec}.env").read_text()
    assert OTHER_SECRET not in env


def test_codex_forwards_its_own_auth_only(bin_dir, tmp_path, monkeypatch):
    rec = tmp_path / "rec"
    monkeypatch.setenv("CODEX_API_KEY", "codex-key-123456")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "anthropic-should-not-pass")
    fake(bin_dir, "codex", CODEX_OK.format(rec=rec))
    HarnessBackend("codex").ask(PROMPT, Verdict)
    env = Path(f"{rec}.env").read_text()
    assert "CODEX_API_KEY=codex-key-123456" in env
    assert "anthropic-should-not-pass" not in env


def test_codex_missing_output_is_a_backend_error(bin_dir):
    fake(bin_dir, "codex", "cat >/dev/null\nexit 0\n")
    with pytest.raises(BackendError, match="(?i)no output|empty"):
        HarnessBackend("codex").ask(PROMPT, Verdict)


def test_repr_and_name():
    backend = HarnessBackend("claude", model="haiku")
    assert backend.name == "claude"
    assert repr(backend) == "HarnessBackend(name='claude', model='haiku')"


def test_unknown_kind_is_rejected():
    with pytest.raises(BackendError):
        HarnessBackend("gemini")  # type: ignore[arg-type]


PROXY_VARS = [
    "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "ALL_PROXY", "SSL_CERT_FILE",
    "SSL_CERT_DIR", "REQUESTS_CA_BUNDLE", "NODE_EXTRA_CA_CERTS",
    "https_proxy", "http_proxy", "no_proxy", "all_proxy",
]  # fmt: skip


def test_proxy_and_ca_variables_are_forwarded(bin_dir, tmp_path, monkeypatch):
    rec = tmp_path / "rec"
    for name in PROXY_VARS:
        monkeypatch.setenv(name, f"value-of-{name}")
    fake(bin_dir, "claude", CLAUDE_OK.format(rec=rec))
    HarnessBackend("claude").ask(PROMPT, Verdict)
    env = Path(f"{rec}.env").read_text().splitlines()
    for name in PROXY_VARS:
        assert f"{name}=value-of-{name}" in env
    assert os.environ["AWS_SECRET_ACCESS_KEY"] == OTHER_SECRET  # the test set it
    assert not any(line.startswith("AWS_SECRET_ACCESS_KEY") for line in env)

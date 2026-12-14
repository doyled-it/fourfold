# Core epic: backends (issue #10)

Branch `feat/backends`. Adds `fourfold/backends/`, tests, hand-written cassettes and
`scripts/live_backend_check.py`. New dependencies: `openai`, `pydantic` (no others).

## Public interfaces

- `fourfold.backends.base`: `Backend` (Protocol: `name`, `ask`, `complete_text`),
  `BackendError`, `redact(text, secrets)`, `BackendBase` (shared `ask` and
  `complete_text`), `strict_schema(model)`.
- `OpenAICompatBackend(model, base_url=None, api_key=None, timeout=120.0)`.
- `HarnessBackend(kind: "claude" | "codex", model=None, timeout=600.0)`.
- `make_backend(endpoint, model, harness, api_key_env=None)`. No CLI flags added.

`ask` parses the reply as JSON (a code fence is tolerated), validates it with Pydantic,
retries once with a prompt that states the validation error (field and message only,
never the model's input or any secret), then raises `BackendError`. `complete_text`
goes through a one-field `{"text": str}` model.

## Decisions

- OpenAI-compatible: strict `json_schema` first (schema closed with
  `additionalProperties: false`, all fields required). On HTTP 400 or 422 it falls back
  once to `json_object` with the schema in the prompt, and remembers the fallback for
  later calls. Auth, permission, timeout and connection errors become `BackendError`
  with fixed messages (an empty `choices` list is also a `BackendError`). With no endpoint the client gets `https://api.openai.com/v1` explicitly, so `OPENAI_BASE_URL` is ignored (use `--endpoint` for another host). Host matching lowercases and strips a trailing dot and `from None`, so no SDK exception text or request object
  reaches a traceback.
- Key lookup: explicit `api_key`, then `FOURFOLD_API_KEY`, then `OPENAI_API_KEY`, but
  `OPENAI_API_KEY` is read only with no `base_url` or host `api.openai.com`. For any
  other endpoint (third party or local) only an explicit key, `--api-key-env` or
  `FOURFOLD_API_KEY` is used, and the error says to pass `--api-key-env`. The
  placeholder `not-needed` is used only when `base_url` is localhost, loopback, private
  or link-local. Added beyond the brief: a real key is refused over plain `http` to a
  non-local host.
- Harness: prompt on stdin, `shell=False`, fresh empty temp dir as cwd (the codex schema
  and output files sit in a sibling dir of the same temp tree, so cwd stays empty), env
  built from an allowlist (`PATH HOME TERM LANG LC_ALL TMPDIR`, proxy and CA variables such as `HTTPS_PROXY` and `SSL_CERT_FILE`, plus the harness's own
  auth variables). Uses `Popen` with `start_new_session` and kills the process group on
  timeout, because `subprocess.run` leaves grandchildren holding the pipes (a fake
  `sleep` script hung the test that way). Non-zero exit gives status plus stderr, redacted and truncated to 500 chars.
- claude flags (checked against `claude -p --help`, v2.1.347): `-p --output-format json
  --json-schema <schema> --tools "" --no-session-persistence --strict-mcp-config
  --disable-slash-commands [--model M]`. The result is read from `structured_output`,
  with the `result` text as a fallback, and `is_error` becomes `BackendError`.
- codex flags (from documented usage): `exec --output-schema F -o OUT --sandbox read-only
  --skip-git-repo-check --ephemeral [-m M] -`. **Codex is not installed on this machine**,
  so these flags are unverified against the real binary and tested only through the fake
  executable. The read-only sandbox blocks network. I did not add `-c` overrides I could
  not check.
- Key handling: `__repr__` shows name, model and credential-stripped base_url only. Keys
  never appear in argv, errors or logs. `redact` also masks `sk-...` shaped tokens.

## For the lead (G gate)

- `claude -p` run with the user's real HOME loads the user's CLAUDE.md, hooks and
  settings. That can change scoring prompts and run hooks. `--bare` avoids it but needs
  an API key (no OAuth). Decide at the G gate whether to use a scratch HOME with
  credentials copied in, or `--bare` with `ANTHROPIC_API_KEY`.
- `scripts/live_backend_check.py` was **not run**. It was only imported
  (`runpy.run_path`) to confirm it loads.

## Test evidence

Red (before any implementation): `ModuleNotFoundError: No module named
'fourfold.backends.base'`, 3 collection errors (base, factory, openai tests).

Review fixes (empty choices, mapping schemas, proxy env, key forwarding) went in test-first: 5 new failures, then green.

Green: `uv run pytest --cov fourfold` gives 90 passed; backends coverage 85 to 100 percent.
`uv run ruff check .` clean, `uv run ruff format --check .` clean.

Tests: `test_backends_base.py` (redact, retry, fences, complete_text),
`test_backends_openai.py` (four hand-written cassettes: json_schema success, invalid JSON
then valid retry, json_schema rejection then json_object, 401; plus key and repr rules),
`test_backends_harness.py` (fake `claude` and `codex` executables: argv, stdin-only prompt,
empty cwd, env allowlist excludes `AWS_SECRET_ACCESS_KEY`, redacted stderr, timeout,
missing executable, temp dir cleanup), `test_backends_factory.py`,
`test_cassettes_secrets.py` (no auth header or fake key in any cassette).

## R gate (lead)

- Review 1: Opus 4.8, high effort (key handling), prepared diff package. No blockers or majors, four minors: empty `choices`, `strict_schema` overwriting mapping fields, proxy and CA variables missing from the harness env, and `OPENAI_API_KEY` forwarding to any endpoint. All fixed. The last was decided by the lead: `OPENAI_API_KEY` is read only with no base URL or for api.openai.com; other hosts need an explicit key, `--api-key-env` or `FOURFOLD_API_KEY`.
- Re-review 1 (Sonnet 5.5) found one important gap: `openai.OpenAI(base_url=None)` reads `OPENAI_BASE_URL`, which could send the key to another host. Fixed: the client always gets an explicit base URL.
- Re-review 2 (Sonnet 5.5): no findings. One nit applied (`removesuffix(".")` instead of `rstrip`).
- Still open: G gate (live run of the claude harness under the sandbox protocol; codex flags unverified because codex is not installed).

## G gate evidence so far (lead)

- Live, OpenAI-compatible backend against the owner's local Ollama (`qwen4:35b-a3b`, `http://localhost:11434/v1`, no key), run from `env -i` with a scratch HOME. Two schema-checked questions through `ask` with the strict json_schema path: "water is wet" gave `{"answer":"agree"}`, "the sky is made of cheese" gave `{"answer":"disagree"}`. The backend repr showed only name, model and base URL.
- Live, claude harness (owner approved exactly one call, 2026-12-14): `make_backend(harness="claude", model="haiku").ask("Answer with agree or disagree: water is wet", ...)` under the owner's real HOME, claude 2.1.347. Result `{"answer":"agree"}`, exit 0, repr showed only name and model. One call was made.
- Files changed under the real HOME, stamp 14:11:19, call finished about 14:11:24. Caused by the call (14:11:21 to 14:11:23): `~/.claude/plugins/store/cc-plugin-agents-md_builtin-b049b47b3618.json`, `~/.claude/remote-settings.json` and `.synced-at`, `~/.claude/session-env/0db608da-.../sessionstart-hook-4.sh` and `starter` (the user's SessionStart hooks did run, as predicted), `~/.claude/file-history/0db608da-.../starter.json`, `~/.config/vercel-plugin/active-session.json` (a plugin hook). Note that `--no-session-persistence` still left session-env and file-history entries. Later changes (14:12 onward: `~/.claude.json`, its backup, `~/.claude/policy-limits.json.*`, `~/.claude/sessions/*.json`, other projects' session transcripts, Orca, Gantry, Zen and OrbStack files) come from other running sessions and apps, not from the call. No file in the worktree or elsewhere in the project changed.
- Known limit (owner decision): codex is not installed, so its adapter is tested only against a fake executable and its flags come from documentation. This does not block G.
- G: passed on this evidence (OpenAI-compatible live on local Ollama, claude harness live, codex recorded as a known limit).

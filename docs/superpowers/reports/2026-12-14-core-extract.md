# core: extract (doyled-it/fourfold#9)

Branch `feat/extract`. Level 3 implementer.

## What was built

A package `fourfold/extract/` (split because the length logic is a separate concern): `__init__.py` holds `Document`, `ExtractionError` and `extract`; `length.py` holds the length handling. Everything is importable from `fourfold.extract`.

## Public interface

- `Document(text, source, kind, title)`, frozen dataclass. `kind` is one of text, markdown, html, pdf, docx, pptx, url, stdin.
- `extract(source, *, extractor="auto") -> Document`. `source` is a path, an http(s) URL or `-`.
- `ExtractionError(Exception)`: missing file, unsupported type, empty text, fetch failure, non-text response, bad scheme, over-size download, missing Docling. Messages say what to do and never include file contents.
- `DEFAULT_MAX_CHARS = 400_000`, `MODEL_LIMITS` (gpt-4o, gpt-4.1, claude, llama3, qwen, gemma; window x 0.6 x 3.5 chars per token), `max_chars_for(model, override)`, `needs_summary(text, max_chars)`, `summarize_to_digest(text, complete, max_chars)`.

## Decisions

- Routing: .txt and .md read as UTF-8 (invalid bytes replaced). .pdf uses pymupdf4llm. .docx, .pptx, .html, .htm and URLs use MarkItDown. `extractor="docling"` applies to pdf, docx and pptx only; html and text ignore it. An unknown extractor name is an error.
- URL fetch uses `requests` (already a MarkItDown dependency, so nothing new). The module does the download itself (streamed, 30 s timeout, 20 MB cap, status and Content-Type checks, only text/html, xhtml and text/plain accepted), then hands the bytes to MarkItDown's `convert_stream`. This keeps the cap and timeout under our control instead of MarkItDown's own fetch. Redirects follow `requests` defaults; a redirect to a non-http scheme is not followed by `requests`.
- MarkItDown runs with `enable_plugins=False`.
- Titles: markdown uses the first `# ` heading, html and URLs use the page title MarkItDown reports, others are None.
- `max_chars_for` picks the longest matching prefix (so `gpt-4.1` beats `gpt-4`-style shorter keys if added later).
- `summarize_to_digest` chunks on paragraph boundaries into pieces of at most `max_chars // 4`, hard-splitting any single paragraph larger than that. The prompt wraps each chunk in `<document>` markers, calls it untrusted data and tells the model to ignore instructions inside it. The second pass runs once, never recursively, so the result can still exceed `max_chars` if the model's digests are very long. Callers who need a hard limit should truncate afterwards.
- Digest prompt says "quote nothing" as the brief asked.

## Dependencies

Added `markitdown[docx,pptx]` (html support is in the base package), `pymupdf4llm`, and the optional extra `docling` (`pip install fourfold[docling]`). Docling is not installed by plain `uv sync`; use `uv sync --extra docling` to get it. Adding it re-resolved the lock, and `uv.lock` changed more than the new packages did (for example typer moved from 0.29.3 to 0.27.3). `pyproject.toml` still says `typer>=0.12.3`, and the CLI tests pass. The lead may want to look at the lock diff.

## Test evidence

RED: before any code existed, `uv run pytest tests/test_extract.py tests/test_extract_length.py` failed at collection with `ModuleNotFoundError: No module named 'fourfold.extract'`. After the implementation, three tests failed for test-side reasons (the prompt text mentioned the `<document>` tag so the test split on it wrongly; the three URL tests shared one cassette, which vcr names per test). Fixed by rewording the prompt and giving each URL test its own hand-written cassette in `tests/cassettes/`.

GREEN: `uv run pytest --cov fourfold`: 78 passed, 93% total coverage (extract 96%, length 100%). `ruff check .` and `ruff format --check .` clean.

Covered: each file kind (txt, md, html, htm, pdf built with PyMuPDF, docx built with python-docx, pptx built with python-pptx), stdin, empty text, empty PDF, missing file, unsupported type, bad schemes, URL via cassette, non-text response, HTTP error, over-size download, timeout argument, network failure, missing Docling message, forced Docling with a stub, unknown extractor, `max_chars_for` precedence, `needs_summary` boundary, chunking, second pass, injection delimiters.

## Notes for the lead

- The tests build PDFs with `import pymupdf as fitz`; pymupdf4llm itself still emits a few SWIG DeprecationWarnings on import. They are harmless.
- Scanned PDFs return empty text and raise the empty-text error. OCR is out of scope.
- The README needed no change; no command was touched.

## Review fixes (Opus 4.8 review)

- `length.py`: any `<document`, `</document>` (any case, optional spaces) inside a chunk is replaced with `[removed]` before the prompt is built, so the chunk cannot close the data block. Test: the prompt holds exactly one opening and one closing tag per chunk. It failed first on the `</document>` and `</DOCUMENT>` cases.
- Regression test: a 302 to `file:///etc/passwd` (hand-written cassette) ends in `ExtractionError` and no local file read happens. It passed on first run because `requests` already refuses the scheme; the test pins that.
- Full suite: 83 passed, 93% coverage, ruff clean. `uv.lock` untouched.

## R gate (lead)

- Review 1: Opus 4.8, medium effort, prepared diff package. No blockers or majors. Minor 1 (digest delimiter not neutralized) fixed: `<document` and `</document` markers are replaced in each chunk. Minor 2 (no test for a file:// redirect) fixed with a cassette-backed regression test.
- Re-review of the fixes: Sonnet 5.5. Nit 1 (one parametrized case could pass without the fix) fixed by counting the bare markers. Nit 2 (Unicode-obfuscated closers such as a zero-width space inside the tag) accepted: a local CLI summarizing the user's own input, low impact.
- Full suite: 83 passed, ruff clean, CI green on the PR head.

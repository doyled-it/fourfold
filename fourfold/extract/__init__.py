"""Turn a file, URL or stdin into plain text for scoring."""

import io
import ipaddress
import socket
import sys
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urljoin, urlparse

import requests

from fourfold.extract.length import (
    DEFAULT_MAX_CHARS,
    MODEL_LIMITS,
    max_chars_for,
    needs_summary,
    summarize_to_digest,
)

__all__ = [
    "DEFAULT_MAX_CHARS",
    "MODEL_LIMITS",
    "Document",
    "ExtractionError",
    "extract",
    "max_chars_for",
    "needs_summary",
    "summarize_to_digest",
]

MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024
FETCH_TIMEOUT_SECONDS = 30
MAX_REDIRECTS = 5

_PLAIN = {".txt": "text", ".md": "markdown"}
_MARKITDOWN = {".docx": "docx", ".pptx": "pptx", ".html": "html", ".htm": "html"}
_DOCLING_KINDS = {"pdf", "docx", "pptx"}
_HTML_TYPES = {"text/html", "application/xhtml+xml"}


class ExtractionError(Exception):
    """A document could not be read. The message says what to do next."""


@dataclass(frozen=True)
class Document:
    text: str
    source: str
    kind: str
    title: str | None


def extract(source: str, *, extractor: str = "auto") -> Document:
    """Read ``source`` (a path, an http(s) URL or ``-`` for stdin)."""
    if extractor not in ("auto", "docling"):
        raise ExtractionError(
            f"Unknown extractor {extractor!r}. Use 'auto' or 'docling'."
        )
    if source == "-":
        return _finish(sys.stdin.read(), source, "stdin", None)
    if "://" in source or source.lower().startswith(("javascript:", "data:", "file:")):
        return _from_url(source)
    return _from_file(source, extractor)


def _finish(text: str, source: str, kind: str, title: str | None) -> Document:
    text = text.strip()
    if not text:
        raise ExtractionError(
            f"No text could be extracted from {source!r}: the result was empty. "
            "Scanned or image-only files need OCR first."
        )
    return Document(text=text, source=source, kind=kind, title=title)


def _from_file(source: str, extractor: str) -> Document:
    path = Path(source)
    if not path.is_file():
        raise ExtractionError(f"File not found: {source}. Check the path.")
    ext = path.suffix.lower()
    if ext in _PLAIN:
        kind = _PLAIN[ext]
        text = path.read_text(encoding="utf-8", errors="replace")
        title = _markdown_title(text) if kind == "markdown" else None
        return _finish(text, source, kind, title)
    kind = "pdf" if ext == ".pdf" else _MARKITDOWN.get(ext)
    if kind is None:
        raise ExtractionError(
            f"Unsupported file type {ext or '(none)'!r}. "
            "Use .txt, .md, .pdf, .docx, .pptx or .html, or pipe the text in with '-'."
        )
    if extractor == "docling" and kind in _DOCLING_KINDS:
        return _finish(_docling_text(path), source, kind, None)
    if kind == "pdf":
        import pymupdf4llm

        return _finish(pymupdf4llm.to_markdown(str(path)), source, kind, None)
    return _markitdown(lambda md: md.convert(str(path)), source, kind)


def _markdown_title(text: str) -> str | None:
    for line in text.splitlines():
        if line.startswith("# "):
            return line[2:].strip() or None
    return None


def _docling_text(path: Path) -> str:
    try:
        from docling.document_converter import DocumentConverter
    except ImportError as err:
        raise ExtractionError(
            "Docling is not installed. Run: pip install fourfold[docling]"
        ) from err
    return DocumentConverter().convert(str(path)).document.export_to_markdown()


def _markitdown(convert, source: str, kind: str) -> Document:
    from markitdown import MarkItDown

    try:
        result = convert(MarkItDown(enable_plugins=False))
    except Exception as err:
        raise ExtractionError(
            f"Could not read {source!r} as {kind}. The file may be damaged or "
            f"password protected ({type(err).__name__})."
        ) from err
    return _finish(result.markdown, source, kind, result.title)


def _check_scheme(url: str) -> None:
    if urlparse(url).scheme.lower() not in ("http", "https"):
        raise ExtractionError(
            "Only http and https URLs are supported. Download the file and pass its path."
        )


def _host_addresses(host: str) -> list[ipaddress.IPv4Address | ipaddress.IPv6Address]:
    try:
        return [ipaddress.ip_address(host)]
    except ValueError:
        pass
    try:
        infos = socket.getaddrinfo(host, None)
    except OSError:
        return []
    return [ipaddress.ip_address(info[4][0].split("%")[0]) for info in infos]


def _is_internal(host: str) -> bool:
    """Loopback, private or link-local (cloud metadata) targets."""
    host = host.lower().removesuffix(".")
    if host == "localhost" or host.endswith(".localhost"):
        return True
    return any(
        ip.is_loopback or ip.is_private or ip.is_link_local or ip.is_unspecified
        for ip in _host_addresses(host)
    )


def _is_link_local(host: str) -> bool:
    return any(ip.is_link_local for ip in _host_addresses(host.lower().removesuffix(".")))


def _get_following_redirects(url: str) -> requests.Response:
    """Fetch url, following redirects by hand.

    The address the user typed is fetched as typed, so a local server works. A redirect
    may not lead from there to a loopback, private or link-local host unless the typed
    address was already such a host, and a link-local address (cloud metadata) is
    never followed.
    """
    typed_host = urlparse(url).hostname or ""
    typed_internal = _is_internal(typed_host) if typed_host else False
    current = url
    for _ in range(MAX_REDIRECTS + 1):
        resp = requests.get(
            current, stream=True, timeout=FETCH_TIMEOUT_SECONDS, allow_redirects=False
        )
        if resp.status_code not in (301, 302, 303, 307, 308):
            return resp
        location = resp.headers.get("Location")
        resp.close()
        if not location:
            raise ExtractionError(f"Could not fetch {url}: a redirect had no target.")
        current = urljoin(current, location)
        _check_scheme(current)
        host = urlparse(current).hostname or ""
        if _is_link_local(host) or (not typed_internal and _is_internal(host)):
            raise ExtractionError(
                f"{url} redirects to an internal address, which fourfold will not "
                "follow. Fetch the page yourself and pass the file."
            )
    raise ExtractionError(f"Could not fetch {url}: too many redirects.")


def _from_url(url: str) -> Document:
    _check_scheme(url)
    try:
        resp = _get_following_redirects(url)
    except requests.RequestException as err:
        raise ExtractionError(
            f"Could not fetch {url} ({type(err).__name__}). Check the address and your "
            "connection, or save the page and pass the file."
        ) from err
    try:
        if resp.status_code >= 400:
            raise ExtractionError(
                f"Could not fetch {url}: the server answered {resp.status_code}."
            )
        ctype = resp.headers.get("Content-Type", "").split(";")[0].strip().lower()
        if ctype not in _HTML_TYPES and ctype != "text/plain":
            raise ExtractionError(
                f"The response from {url} is not text or HTML ({ctype or 'no type'}). "
                "Download the file and pass its path."
            )
        data = _read_capped(resp, url)
    finally:
        resp.close()
    if ctype == "text/plain":
        return _finish(data.decode("utf-8", errors="replace"), url, "url", None)
    from markitdown import StreamInfo

    stream_info = StreamInfo(extension=".html", mimetype="text/html", url=url)
    return _markitdown(
        lambda md: md.convert_stream(io.BytesIO(data), stream_info=stream_info),
        url,
        "url",
    )


def _read_capped(resp, url: str) -> bytes:
    data = bytearray()
    for chunk in resp.iter_content(chunk_size=64 * 1024):
        data.extend(chunk)
        if len(data) > MAX_DOWNLOAD_BYTES:
            raise ExtractionError(
                f"{url} is larger than the 20 MB download limit. "
                "Download it and pass a trimmed file."
            )
    return bytes(data)

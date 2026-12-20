import io
import sys

import pytest

from fourfold import extract as extract_mod
from fourfold.extract import Document, ExtractionError, extract


@pytest.fixture
def pdf_file(tmp_path):
    import pymupdf as fitz

    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Taxes fund public goods.")
    path = tmp_path / "essay.pdf"
    doc.save(path)
    return path


@pytest.fixture
def docx_file(tmp_path):
    import docx

    d = docx.Document()
    d.add_heading("A Title", 1)
    d.add_paragraph("Workers deserve a say in their firms.")
    path = tmp_path / "essay.docx"
    d.save(path)
    return path


@pytest.fixture
def pptx_file(tmp_path):
    from pptx import Presentation

    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "Slide Title"
    slide.placeholders[1].text = "Borders should be open."
    path = tmp_path / "deck.pptx"
    prs.save(path)
    return path


def test_txt(tmp_path):
    p = tmp_path / "a.txt"
    p.write_text("Plain words.", encoding="utf-8")
    doc = extract(str(p))
    assert doc == Document(text="Plain words.", source=str(p), kind="text", title=None)


def test_markdown(tmp_path):
    p = tmp_path / "a.md"
    p.write_text("# Heading\n\nBody text.", encoding="utf-8")
    doc = extract(str(p))
    assert doc.kind == "markdown"
    assert doc.text.startswith("# Heading")
    assert doc.title == "Heading"


def test_html(tmp_path):
    p = tmp_path / "a.html"
    p.write_text(
        "<html><head><title>Hi</title></head><body><p>Some prose here.</p></body></html>"
    )
    doc = extract(str(p))
    assert doc.kind == "html"
    assert "Some prose here." in doc.text
    assert doc.title == "Hi"


def test_htm_extension(tmp_path):
    p = tmp_path / "a.htm"
    p.write_text("<html><body><p>Old school.</p></body></html>")
    assert extract(str(p)).kind == "html"


def test_pdf(pdf_file):
    doc = extract(str(pdf_file))
    assert doc.kind == "pdf"
    assert "Taxes fund public goods." in doc.text


def test_docx(docx_file):
    doc = extract(str(docx_file))
    assert doc.kind == "docx"
    assert "Workers deserve a say" in doc.text


def test_pptx(pptx_file):
    doc = extract(str(pptx_file))
    assert doc.kind == "pptx"
    assert "Borders should be open." in doc.text


def test_stdin(monkeypatch):
    monkeypatch.setattr(sys, "stdin", io.StringIO("From a pipe."))
    doc = extract("-")
    assert doc == Document(text="From a pipe.", source="-", kind="stdin", title=None)


def test_empty_stdin_errors(monkeypatch):
    monkeypatch.setattr(sys, "stdin", io.StringIO("  \n"))
    with pytest.raises(ExtractionError, match="empty"):
        extract("-")


def test_missing_file(tmp_path):
    with pytest.raises(ExtractionError, match="not found"):
        extract(str(tmp_path / "nope.txt"))


def test_unsupported_type(tmp_path):
    p = tmp_path / "a.xyz"
    p.write_text("secret contents here")
    with pytest.raises(ExtractionError, match="Unsupported") as e:
        extract(str(p))
    assert "secret contents" not in str(e.value)


def test_empty_file_errors(tmp_path):
    p = tmp_path / "a.txt"
    p.write_text("   \n")
    with pytest.raises(ExtractionError, match="empty"):
        extract(str(p))


def test_empty_pdf_errors(tmp_path):
    import pymupdf as fitz

    d = fitz.open()
    d.new_page()
    p = tmp_path / "blank.pdf"
    d.save(p)
    with pytest.raises(ExtractionError, match="empty"):
        extract(str(p))


@pytest.mark.parametrize(
    "url", ["file:///etc/passwd", "ftp://example.com/a", "javascript:1"]
)
def test_bad_scheme(url):
    with pytest.raises(ExtractionError, match="http"):
        extract(url)


@pytest.mark.vcr
def test_url_extraction():
    doc = extract("https://example.com/")
    assert doc.kind == "url"
    assert doc.source == "https://example.com/"
    assert "Markets work best when lightly regulated." in doc.text
    assert doc.title == "Example Page"


@pytest.mark.vcr
def test_url_non_text_response():
    with pytest.raises(ExtractionError, match="not text"):
        extract("https://example.com/data.bin")


@pytest.mark.vcr
def test_url_http_error():
    with pytest.raises(ExtractionError, match="404"):
        extract("https://example.com/missing")


def test_url_over_size_cap(monkeypatch):
    class Resp:
        status_code = 200
        headers = {"Content-Type": "text/html"}

        def iter_content(self, chunk_size):
            for _ in range(3):
                yield b"x" * (8 * 1024 * 1024)

        def close(self):
            pass

    monkeypatch.setattr(extract_mod.requests, "get", lambda *a, **k: Resp())
    with pytest.raises(ExtractionError, match="20 MB"):
        extract("https://example.com/huge")


def test_url_fetch_uses_timeout(monkeypatch):
    seen = {}

    class Resp:
        status_code = 200
        headers = {"Content-Type": "text/html"}

        def iter_content(self, chunk_size):
            yield b"<html><body><p>Hello there.</p></body></html>"

        def close(self):
            pass

    def fake_get(url, **kw):
        seen.update(kw)
        return Resp()

    monkeypatch.setattr(extract_mod.requests, "get", fake_get)
    extract("https://example.com/x")
    assert seen["timeout"] == 30
    assert seen["stream"] is True


def test_url_network_failure(monkeypatch):
    def boom(*a, **k):
        raise extract_mod.requests.ConnectionError("down")

    monkeypatch.setattr(extract_mod.requests, "get", boom)
    with pytest.raises(ExtractionError, match="Could not fetch"):
        extract("https://example.com/x")


def test_docling_missing_message(pdf_file, monkeypatch):
    monkeypatch.setitem(sys.modules, "docling", None)
    monkeypatch.setitem(sys.modules, "docling.document_converter", None)
    with pytest.raises(ExtractionError, match=r"pip install fourfold\[docling\]"):
        extract(str(pdf_file), extractor="docling")


def test_docling_used_when_forced(pdf_file, monkeypatch):
    import types

    class Result:
        class document:
            @staticmethod
            def export_to_markdown():
                return "Docling text."

    class DC:
        def convert(self, path):
            return Result()

    mod = types.ModuleType("docling.document_converter")
    mod.DocumentConverter = DC
    monkeypatch.setitem(sys.modules, "docling", types.ModuleType("docling"))
    monkeypatch.setitem(sys.modules, "docling.document_converter", mod)
    doc = extract(str(pdf_file), extractor="docling")
    assert doc.text == "Docling text."
    assert doc.kind == "pdf"


def test_unknown_extractor(tmp_path):
    p = tmp_path / "a.txt"
    p.write_text("hi")
    with pytest.raises(ExtractionError, match="extractor"):
        extract(str(p), extractor="magic")


@pytest.mark.vcr
def test_url_redirect_to_file_scheme_is_refused(monkeypatch):
    def no_local_reads(*a, **k):
        raise AssertionError("a local file was read")

    monkeypatch.setattr(extract_mod.Path, "read_text", no_local_reads)
    monkeypatch.setattr(extract_mod.Path, "is_file", no_local_reads)
    with pytest.raises(ExtractionError, match="http and https"):
        extract("https://example.com/redir")


class _Redirect:
    def __init__(self, location):
        self.status_code = 302
        self.headers = {"Location": location}

    def close(self):
        pass


class _Page:
    status_code = 200
    headers = {"Content-Type": "text/plain"}

    def iter_content(self, chunk_size):
        yield b"Plain page text."

    def close(self):
        pass


def _serve(monkeypatch, responses):
    calls = []

    def fake_get(url, **kw):
        calls.append((url, kw))
        return responses[url]

    monkeypatch.setattr(extract_mod.requests, "get", fake_get)
    return calls


@pytest.mark.parametrize(
    "target",
    [
        "http://169.254.169.254/latest/meta-data/",
        "http://127.0.0.1:8080/admin",
        "http://localhost/x",
        "http://10.0.0.5/x",
        "http://[::1]/x",
    ],
)
def test_url_redirect_to_internal_host_is_refused(monkeypatch, target):
    calls = _serve(monkeypatch, {"https://example.com/a": _Redirect(target)})
    with pytest.raises(ExtractionError, match="internal address"):
        extract("https://example.com/a")
    assert [c[0] for c in calls] == ["https://example.com/a"]
    assert calls[0][1]["allow_redirects"] is False


def test_url_redirect_to_a_name_that_resolves_internally_is_refused(monkeypatch):
    _serve(monkeypatch, {"https://example.com/a": _Redirect("https://sneaky.test/x")})

    def resolve(host, *a, **k):
        ip = "10.1.2.3" if host == "sneaky.test" else "93.184.216.34"
        return [(2, 1, 6, "", (ip, 0))]

    monkeypatch.setattr(extract_mod.socket, "getaddrinfo", resolve)
    with pytest.raises(ExtractionError, match="internal address"):
        extract("https://example.com/a")


def test_url_public_redirect_is_followed(monkeypatch):
    calls = _serve(
        monkeypatch,
        {
            "https://example.com/a": _Redirect("/b"),
            "https://example.com/b": _Page(),
        },
    )
    monkeypatch.setattr(
        extract_mod.socket,
        "getaddrinfo",
        lambda *a, **k: [(2, 1, 6, "", ("93.184.216.34", 0))],
    )
    doc = extract("https://example.com/a")
    assert doc.text.strip() == "Plain page text."
    assert [c[0] for c in calls] == ["https://example.com/a", "https://example.com/b"]


def test_url_typed_local_address_is_fetched_and_may_redirect_locally(monkeypatch):
    calls = _serve(
        monkeypatch,
        {
            "http://localhost:8000/a": _Redirect("http://127.0.0.1:8000/b"),
            "http://127.0.0.1:8000/b": _Page(),
        },
    )
    doc = extract("http://localhost:8000/a")
    assert doc.text.strip() == "Plain page text."
    assert len(calls) == 2


def test_url_typed_local_address_still_refuses_metadata_redirect(monkeypatch):
    _serve(
        monkeypatch,
        {"http://localhost:8000/a": _Redirect("http://169.254.169.254/latest/")},
    )
    with pytest.raises(ExtractionError, match="internal address"):
        extract("http://localhost:8000/a")


def test_url_too_many_redirects(monkeypatch):
    monkeypatch.setattr(
        extract_mod.socket,
        "getaddrinfo",
        lambda *a, **k: [(2, 1, 6, "", ("93.184.216.34", 0))],
    )
    _serve(monkeypatch, {"https://example.com/a": _Redirect("https://example.com/a")})
    with pytest.raises(ExtractionError, match="too many redirects"):
        extract("https://example.com/a")

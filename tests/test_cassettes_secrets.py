from pathlib import Path

CASSETTES = Path(__file__).parent / "cassettes"
FAKE_KEYS = ("sk-test-FAKE-0123456789abcdef", "sk-ant-FAKEKEY-0123456789")
FORBIDDEN_HEADERS = ("authorization", "x-api-key", "api-key", "openai-organization")


def test_cassettes_exist():
    assert list(CASSETTES.glob("*.yaml"))


def test_no_cassette_holds_an_auth_header_or_a_key():
    for path in CASSETTES.glob("*.yaml"):
        text = path.read_text().lower()
        for header in FORBIDDEN_HEADERS:
            assert f"{header}:" not in text, f"{path.name} has a {header} header"
        for key in FAKE_KEYS:
            assert key.lower() not in text, f"{path.name} contains a test key"

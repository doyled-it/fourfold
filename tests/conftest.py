import pytest


@pytest.fixture(scope="module")
def vcr_config() -> dict:
    """Settings for pytest-recording cassettes.

    Secrets never reach a cassette: auth headers and key-bearing query
    parameters are dropped before a recording is written.
    """
    return {
        "filter_headers": [
            "authorization",
            "x-api-key",
            "api-key",
            "openai-organization",
            "anthropic-version",
        ],
        "filter_query_parameters": ["key", "api_key"],
        "decode_compressed_response": True,
    }


@pytest.fixture(scope="module")
def vcr_cassette_dir(request: pytest.FixtureRequest) -> str:
    return str(request.config.rootpath / "tests" / "cassettes")

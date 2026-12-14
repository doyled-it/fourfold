import socket

import pytest


def test_tests_cannot_reach_the_network():
    """pytest-recording blocks sockets, so no test can fetch a live URL."""
    with pytest.raises(Exception, match="(?i)network"):
        socket.create_connection(("example.com", 80), timeout=1)

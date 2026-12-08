"""Client address behind proxies (deployment on the DCISM server: browser ->
Apache -> Next.js -> Flask). Only the proxies we run are trusted: a visitor's
own X-Forwarded-For entries never pick the address the rate limiter uses."""
import pytest

from app import create_app
from tests.conftest import TestConfig


def _addr_app(hops):
    class Cfg(TestConfig):
        TRUSTED_PROXY_HOPS = hops

    app = create_app(Cfg)
    from app.core.middleware import client_ip

    app.add_url_rule("/api/test-addr", "test_addr", lambda: client_ip())
    return app.test_client()


def test_no_trusted_proxy_ignores_forwarded_for():
    client = _addr_app(0)
    res = client.get("/api/test-addr", headers={"X-Forwarded-For": "6.6.6.6"}, environ_base={"REMOTE_ADDR": "10.0.0.5"})
    assert res.get_data(as_text=True) == "10.0.0.5"


def test_one_trusted_proxy_takes_the_entry_it_appended():
    client = _addr_app(1)
    # The visitor forged 6.6.6.6; Apache appended the real address last.
    res = client.get("/api/test-addr", headers={"X-Forwarded-For": "6.6.6.6, 203.0.113.9"}, environ_base={"REMOTE_ADDR": "127.0.0.1"})
    assert res.get_data(as_text=True) == "203.0.113.9"


@pytest.mark.parametrize("value,expected", [("", 0), ("1", 1), ("2", 2)])
def test_hops_come_from_the_environment(monkeypatch, value, expected):
    import importlib

    import app.config as config

    monkeypatch.setenv("TRUSTED_PROXY_HOPS", value)
    assert importlib.reload(config).Config.TRUSTED_PROXY_HOPS == expected
    monkeypatch.delenv("TRUSTED_PROXY_HOPS")
    importlib.reload(config)

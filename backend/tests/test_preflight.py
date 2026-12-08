"""`flask preflight`: one command for docs/DEMO.md's "30 minutes before"
checks. Weather is stubbed by conftest; Google's key endpoint is stubbed here."""
import pytest
import requests

from app import preflight
from app.models.base import db
from tests.conftest import CEBU_LOCATION, FakeHTTPResponse, make_item, make_outfit, make_user


@pytest.fixture
def google_up(monkeypatch):
    state = {"resp": FakeHTTPResponse(200, {"keys": [{"kid": "a"}, {"kid": "b"}]})}

    def fake_fetch():
        if isinstance(state["resp"], Exception):
            raise state["resp"]
        return state["resp"]

    monkeypatch.setattr(preflight, "_fetch_google_keys", fake_fetch)
    return state


@pytest.fixture
def configured(app):
    app.config.update(GOOGLE_CLIENT_ID="id.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET="secret")
    return app


def demo_account(with_city=True):
    user = make_user("demo@fittr.dev")
    if with_city:
        user.home_location = dict(CEBU_LOCATION)
    top, bottom = make_item(user, "upperwear", color="navy"), make_item(user, "lowerwear", color="khaki")
    make_item(user, "footwear", color="white")
    for it in (top, bottom):
        it.cv_backend = "sam2+openfashionclip"
    db.session.commit()
    make_outfit(user, [top, bottom])
    return user


def run(app, *args):
    return app.test_cli_runner().invoke(args=["preflight", *args])


def test_a_ready_server_passes(configured, google_up):
    user = demo_account()
    for it in user.items:
        it.cv_backend = "sam2+openfashionclip"
    db.session.commit()
    result = run(configured, "--email", "demo@fittr.dev")
    lines = result.output.splitlines()
    for name in ("Settings", "Database", "Storage", "Queue", "Google", "Demo account", "Weather", "Today's outfit"):
        assert any(line.startswith("PASS") and name in line for line in lines), (name, result.output)
    assert "24.3 C" in result.output  # the stubbed Open-Meteo reading
    # The test config runs the stand-in, which is a WARN, not a failure.
    assert any(line.startswith("WARN") and "AI models" in line for line in lines)
    assert result.exit_code == 0, result.output


def test_no_google_client_fails(app, google_up):
    result = run(app)
    assert result.exit_code == 1
    assert any(l.startswith("FAIL") and "Settings" in l and "nobody can sign in" in l
               for l in result.output.splitlines())


def test_weather_down_fails(configured, google_up, weather_stub):
    demo_account()
    weather_stub.forecast = requests.Timeout("timed out")
    result = run(configured, "--email", "demo@fittr.dev")
    assert result.exit_code == 1
    assert any(l.startswith("FAIL") and "Weather" in l for l in result.output.splitlines())


def test_google_keys_unreachable_fails(configured, google_up):
    google_up["resp"] = requests.ConnectionError("no route")
    result = run(configured)
    assert result.exit_code == 1
    assert any(l.startswith("FAIL") and "Google" in l for l in result.output.splitlines())


def test_account_problems_are_named(configured, google_up):
    result = run(configured, "--email", "nobody@fittr.dev")
    assert result.exit_code == 1 and "sign in once with Google" in result.output

    user = demo_account(with_city=False)
    stuck = make_item(user, "upperwear")
    stuck.status = "processing"
    db.session.commit()
    result = run(configured, "--email", "demo@fittr.dev")
    out = result.output
    assert "1 processing/failed" in out and "no saved city" in out
    assert result.exit_code == 0  # warnings only: the demo still works


def test_a_crashing_check_is_a_fail_not_a_crash(configured, google_up, monkeypatch):
    def boom():
        raise RuntimeError("database is locked")
    monkeypatch.setattr(preflight, "check_database", boom)
    result = run(configured)
    assert result.exit_code == 1
    assert "FAIL  Database" in result.output and "database is locked" in result.output
